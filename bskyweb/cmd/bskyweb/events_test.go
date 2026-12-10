package main

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

type recordedServerEvent struct {
	Source   string            `json:"source"`
	Time     int64             `json:"time"`
	Event    string            `json:"event"`
	Payload  map[string]string `json:"payload"`
	Metadata struct {
		Base map[string]string `json:"base"`
	} `json:"metadata"`
}

func closeEventsClient(t *testing.T, client *eventsClient) {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if err := client.Close(ctx); err != nil {
		t.Fatal(err)
	}
}

func TestEventsClientBatchingAndShutdown(t *testing.T) {
	batches := make(chan []recordedServerEvent, 2)
	endpoint := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost || r.URL.Path != "/t" || r.Header.Get("Content-Type") != "application/json" {
			t.Errorf("unexpected request: %s %s %s", r.Method, r.URL, r.Header.Get("Content-Type"))
		}
		var batch struct {
			Events []recordedServerEvent `json:"events"`
		}
		if err := json.NewDecoder(r.Body).Decode(&batch); err != nil {
			t.Error(err)
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		batches <- batch.Events
		w.WriteHeader(http.StatusAccepted)
	}))
	defer endpoint.Close()
	client, err := newEventsClient(endpoint.URL + "/")
	if err != nil {
		t.Fatal(err)
	}
	defer closeEventsClient(t, client)

	before := time.Now().UnixMilli()
	payload := map[string]string{"context": "profile", "store": "appStore"}
	for range eventsBatchSize {
		client.Track("appQrCard:storeRedirect", payload)
	}
	payload["context"] = "post"

	select {
	case events := <-batches:
		if len(events) != eventsBatchSize {
			t.Fatalf("got %d events, want %d", len(events), eventsBatchSize)
		}
		for _, event := range events {
			if event.Source != "app-server" || event.Event != "appQrCard:storeRedirect" {
				t.Fatalf("unexpected event: %+v", event)
			}
			if event.Time < before || event.Time > time.Now().UnixMilli() {
				t.Fatalf("invalid millisecond timestamp: %d", event.Time)
			}
			if event.Payload["context"] != "profile" || event.Payload["store"] != "appStore" {
				t.Fatalf("payload was not snapshotted: %+v", event.Payload)
			}
			if len(event.Metadata.Base) != 1 || event.Metadata.Base["deviceId"] != "app-server" {
				t.Fatalf("unexpected identity metadata: %+v", event.Metadata.Base)
			}
		}
	case <-time.After(5 * time.Second):
		t.Fatal("batch-size threshold did not trigger a flush")
	}

	client.Track("appQrCard:storeRedirect", payload)
	closeEventsClient(t, client)
	select {
	case events := <-batches:
		if len(events) != 1 || events[0].Payload["context"] != "post" {
			t.Fatalf("unexpected shutdown batch: %+v", events)
		}
	default:
		t.Fatal("shutdown did not flush the final event")
	}
}

func TestEventsClientQueueBoundAndConcurrentClose(t *testing.T) {
	client := &eventsClient{flush: make(chan struct{}, 1)}
	var producers sync.WaitGroup
	for range 10 {
		producers.Go(func() {
			for range eventsQueueSize {
				client.Track("test", nil)
			}
		})
	}
	producers.Wait()
	if len(client.queue) != eventsQueueSize {
		t.Fatalf("queue length = %d, want %d", len(client.queue), eventsQueueSize)
	}

	// Closing while producers run must not panic or leave events queued after close.
	running, err := newEventsClient("http://127.0.0.1:1")
	if err != nil {
		t.Fatal(err)
	}
	for range 10 {
		producers.Go(func() { running.Track("test", nil) })
	}
	closeEventsClient(t, running)
	producers.Wait()
	if len(running.queue) != 0 {
		t.Fatalf("closed client retained %d events", len(running.queue))
	}
}

func TestEventsClientFailedBatchIsNotRetried(t *testing.T) {
	var requests atomic.Int32
	endpoint := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		requests.Add(1)
		_, _ = io.Copy(io.Discard, r.Body)
		w.WriteHeader(http.StatusServiceUnavailable)
	}))
	defer endpoint.Close()
	client, err := newEventsClient(endpoint.URL)
	if err != nil {
		t.Fatal(err)
	}
	client.Track("test", nil)
	closeEventsClient(t, client)
	closeEventsClient(t, client)
	if requests.Load() != 1 {
		t.Fatalf("got %d requests, want one attempt", requests.Load())
	}
}

func TestEventsClientShutdownCancelsInFlightRequest(t *testing.T) {
	started := make(chan struct{})
	endpoint := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = io.Copy(io.Discard, r.Body)
		close(started)
		<-r.Context().Done()
	}))
	defer endpoint.Close()
	client, err := newEventsClient(endpoint.URL)
	if err != nil {
		t.Fatal(err)
	}
	defer closeEventsClient(t, client)
	for range eventsBatchSize {
		client.Track("test", nil)
	}
	select {
	case <-started:
	case <-time.After(5 * time.Second):
		t.Fatal("request did not start")
	}

	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if err := client.Close(ctx); err != context.Canceled {
		t.Fatalf("Close = %v, want context.Canceled", err)
	}
	select {
	case <-client.done:
	case <-time.After(5 * time.Second):
		t.Fatal("worker did not stop after shutdown was canceled")
	}
}
