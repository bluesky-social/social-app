package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"testing"

	"github.com/labstack/echo/v4"
)

const (
	testIPhoneUA  = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1"
	testAndroidUA = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36"
	testDesktopUA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15"
)

func appQrTestRequest(target, ua string, events *eventsClient) *httptest.ResponseRecorder {
	e := echo.New()
	server := &Server{events: events}
	page := func(c echo.Context) error { return c.String(http.StatusOK, "page") }
	e.GET("/profile/:handleOrDID", page, server.AppQrStoreRedirect)
	e.GET("/profile/:handleOrDID/post/:rkey", page, server.AppQrStoreRedirect)

	req := httptest.NewRequest(http.MethodGet, target, nil)
	req.Header.Set("User-Agent", ua)
	rec := httptest.NewRecorder()
	e.ServeHTTP(rec, req)
	return rec
}

func TestAppQrStoreRedirectIOS(t *testing.T) {
	rec := appQrTestRequest("/profile/alice.com?ref=web_qr", testIPhoneUA, nil)
	if rec.Code != http.StatusFound {
		t.Fatalf("status = %d, want 302", rec.Code)
	}
	want := "https://apps.apple.com/app/apple-store/id6444370199?pt=125740344&ct=web_qr&mt=8"
	if got := rec.Header().Get("Location"); got != want {
		t.Fatalf("Location = %q, want %q", got, want)
	}
	if got := rec.Header().Get("Cache-Control"); got != "no-store" {
		t.Fatalf("Cache-Control = %q, want no-store", got)
	}
}

func TestAppQrStoreRedirectAndroid(t *testing.T) {
	path := "/profile/did:plc:abc/post/3abc"
	rec := appQrTestRequest(path+"?ref=web_qr", testAndroidUA, nil)
	if rec.Code != http.StatusFound {
		t.Fatalf("status = %d, want 302", rec.Code)
	}
	loc, err := url.Parse(rec.Header().Get("Location"))
	if err != nil {
		t.Fatal(err)
	}
	if loc.Host != "play.google.com" || loc.Path != "/store/apps/details" {
		t.Fatalf("unexpected store URL: %s", loc)
	}
	if got := loc.Query().Get("id"); got != "xyz.blueskyweb.app" {
		t.Fatalf("id = %q", got)
	}
	referrer, err := url.ParseQuery(loc.Query().Get("referrer"))
	if err != nil {
		t.Fatal(err)
	}
	for key, want := range map[string]string{
		"utm_source":   "web_qr",
		"utm_medium":   "qr",
		"utm_campaign": "web_qr",
		"utm_content":  path,
	} {
		if got := referrer.Get(key); got != want {
			t.Errorf("referrer %s = %q, want %q", key, got, want)
		}
	}
}

func TestAppQrStoreRedirectFallsThrough(t *testing.T) {
	for _, tc := range []struct {
		name   string
		target string
		ua     string
	}{
		{name: "desktop with ref", target: "/profile/alice.com?ref=web_qr", ua: testDesktopUA},
		{name: "phone without ref", target: "/profile/alice.com", ua: testIPhoneUA},
		{name: "phone with other ref", target: "/profile/alice.com/post/3abc?ref=other", ua: testAndroidUA},
	} {
		t.Run(tc.name, func(t *testing.T) {
			rec := appQrTestRequest(tc.target, tc.ua, nil)
			if rec.Code != http.StatusOK || rec.Body.String() != "page" {
				t.Fatalf("got %d %q, want the page", rec.Code, rec.Body.String())
			}
		})
	}
}

func TestAppQrStoreRedirectEvents(t *testing.T) {
	for _, tc := range []struct {
		name    string
		target  string
		ua      string
		context string
		store   string
	}{
		{name: "iOS profile", target: "/profile/alice.com?ref=web_qr", ua: testIPhoneUA, context: "profile", store: "appStore"},
		{name: "iOS post", target: "/profile/alice.com/post/3abc?ref=web_qr", ua: testIPhoneUA, context: "post", store: "appStore"},
		{name: "Android profile", target: "/profile/alice.com?ref=web_qr", ua: testAndroidUA, context: "profile", store: "playStore"},
		{name: "Android post", target: "/profile/alice.com/post/3abc?ref=web_qr", ua: testAndroidUA, context: "post", store: "playStore"},
		{name: "desktop", target: "/profile/alice.com?ref=web_qr", ua: testDesktopUA},
		{name: "untagged phone", target: "/profile/alice.com", ua: testIPhoneUA},
		{name: "other ref", target: "/profile/alice.com/post/3abc?ref=other", ua: testAndroidUA},
	} {
		t.Run(tc.name, func(t *testing.T) {
			events := &eventsClient{flush: make(chan struct{}, 1)}
			rec := appQrTestRequest(tc.target, tc.ua, events)
			if tc.store == "" {
				if len(events.queue) != 0 {
					t.Fatal("fallthrough emitted an event")
				}
				return
			}
			if rec.Code != http.StatusFound || len(events.queue) != 1 {
				t.Fatalf("status = %d, events = %d; want 302 and one event", rec.Code, len(events.queue))
			}
			var event recordedServerEvent
			if err := json.Unmarshal(events.queue[0], &event); err != nil {
				t.Fatal(err)
			}
			if event.Event != "appQrCard:storeRedirect" || len(event.Payload) != 2 || event.Payload["context"] != tc.context || event.Payload["store"] != tc.store {
				t.Fatalf("unexpected redirect event: %+v", event)
			}
		})
	}
}
