package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"

	"github.com/prometheus/client_golang/prometheus"
	"github.com/prometheus/client_golang/prometheus/promauto"
)

const (
	eventsQueueSize     = 1000
	eventsBatchSize     = 100
	eventsFlushInterval = 10 * time.Second
)

var eventsTotal = promauto.NewCounterVec(prometheus.CounterOpts{
	Name: "bskyweb_events_total",
	Help: "Analytics events by delivery result (sent, failed, or dropped).",
}, []string{"result"})

/** eventsClient sends best-effort analytics without blocking page requests on HTTP. */
type eventsClient struct {
	endpoint string
	http     *http.Client
	ctx      context.Context
	cancel   context.CancelFunc
	flush    chan struct{}
	stop     chan struct{}
	done     chan struct{}

	mu     sync.Mutex
	queue  []json.RawMessage
	closed bool
}

func newEventsClient(apiHost string) (*eventsClient, error) {
	if apiHost == "" {
		return nil, nil
	}
	u, err := url.Parse(apiHost)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" || u.RawQuery != "" || u.ForceQuery || u.Fragment != "" || u.User != nil {
		return nil, fmt.Errorf("events API host must be an absolute HTTP(S) URL without credentials, query, or fragment")
	}
	u.Path = strings.TrimRight(u.Path, "/") + "/t"
	ctx, cancel := context.WithCancel(context.Background())
	client := &eventsClient{
		endpoint: u.String(),
		http: &http.Client{
			Timeout: 5 * time.Second,
			CheckRedirect: func(*http.Request, []*http.Request) error {
				return http.ErrUseLastResponse
			},
		},
		ctx:    ctx,
		cancel: cancel,
		flush:  make(chan struct{}, 1),
		stop:   make(chan struct{}),
		done:   make(chan struct{}),
	}
	go client.run()
	return client, nil
}

/** Track snapshots the payload without identifying visitors. */
func (client *eventsClient) Track(event string, payload any) {
	if client == nil {
		return
	}
	/* Middleman requires deviceId even for server events, but sessionId is optional. */
	encoded, err := json.Marshal(map[string]any{
		"source":  "app-server",
		"time":    time.Now().UnixMilli(),
		"event":   event,
		"payload": payload,
		"metadata": map[string]any{
			"base": map[string]string{"deviceId": "app-server"},
		},
	})
	if err != nil {
		eventsTotal.WithLabelValues("failed").Inc()
		log.Warnf("encoding analytics event %s failed: %s", event, err)
		return
	}

	client.mu.Lock()
	defer client.mu.Unlock()
	if client.closed || len(client.queue) >= eventsQueueSize {
		eventsTotal.WithLabelValues("dropped").Inc()
		return
	}
	client.queue = append(client.queue, encoded)
	if len(client.queue) >= eventsBatchSize {
		select {
		case client.flush <- struct{}{}:
		default:
		}
	}
}

func (client *eventsClient) run() {
	defer close(client.done)
	ticker := time.NewTicker(eventsFlushInterval)
	defer ticker.Stop()
	for {
		select {
		case <-ticker.C:
			client.sendQueued()
		case <-client.flush:
			client.sendQueued()
		case <-client.stop:
			client.sendQueued()
			return
		}
	}
}

func (client *eventsClient) sendQueued() {
	client.mu.Lock()
	events := client.queue
	client.queue = nil
	client.mu.Unlock()
	if len(events) == 0 {
		return
	}

	if err := client.sendBatch(events); err != nil {
		eventsTotal.WithLabelValues("failed").Add(float64(len(events)))
		log.Warnf("sending analytics batch failed: %s", err)
		return
	}
	eventsTotal.WithLabelValues("sent").Add(float64(len(events)))
}

func (client *eventsClient) sendBatch(events []json.RawMessage) error {
	body, err := json.Marshal(struct {
		Events []json.RawMessage `json:"events"`
	}{Events: events})
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(client.ctx, http.MethodPost, client.endpoint, bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	res, err := client.http.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	_, _ = io.Copy(io.Discard, io.LimitReader(res.Body, 4096))
	if res.StatusCode < 200 || res.StatusCode >= 300 {
		return fmt.Errorf("unexpected status: %d", res.StatusCode)
	}
	return nil
}

/** Close stops accepting events and flushes within the shutdown deadline. */
func (client *eventsClient) Close(ctx context.Context) error {
	if client == nil {
		return nil
	}
	client.mu.Lock()
	if !client.closed {
		client.closed = true
		close(client.stop)
	}
	client.mu.Unlock()
	defer client.cancel()

	select {
	case <-client.done:
		return nil
	case <-ctx.Done():
		return ctx.Err()
	}
}
