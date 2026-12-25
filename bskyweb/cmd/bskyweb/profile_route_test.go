package main

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"

	appbsky "github.com/bluesky-social/indigo/api/bsky"
	"github.com/bluesky-social/indigo/xrpc"
	"github.com/labstack/echo/v4"
)

// appviewProfileServer stubs ActorGetProfile and FeedGetAuthorFeed for WebProfile.
func appviewProfileServer(t *testing.T, profile *appbsky.ActorDefs_ProfileViewDetailed, profileStatus int) *httptest.Server {
	t.Helper()
	return httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/xrpc/app.bsky.actor.getProfile":
			if profileStatus == 0 {
				profileStatus = http.StatusOK
			}
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(profileStatus)
			if profile != nil && profileStatus == http.StatusOK {
				if err := json.NewEncoder(w).Encode(profile); err != nil {
					t.Errorf("encode profile: %v", err)
				}
			}
		case "/xrpc/app.bsky.feed.getAuthorFeed":
			w.Header().Set("Content-Type", "application/json")
			if err := json.NewEncoder(w).Encode(map[string]any{"feed": []any{}}); err != nil {
				t.Errorf("encode author feed: %v", err)
			}
		default:
			t.Errorf("unexpected appview call %s", r.URL.String())
			http.Error(w, "unexpected", http.StatusBadRequest)
		}
	}))
}

func newProfileTestServer(t *testing.T, profile *appbsky.ActorDefs_ProfileViewDetailed, profileStatus int) *httptest.Server {
	t.Helper()
	appview := appviewProfileServer(t, profile, profileStatus)
	t.Cleanup(appview.Close)

	e := echo.New()
	e.HideBanner = true
	e.Renderer = newFeatureGateTestRenderer()
	srv := &Server{
		echo:  e,
		xrpcc: &xrpc.Client{Client: appview.Client(), Host: appview.URL},
		cfg:   &Config{},
	}
	registerProfilePageRoutes(e, srv)
	return httptest.NewServer(e)
}

func TestWebProfile_GETAndHEAD(t *testing.T) {
	profile := newProfileViewDetailed()
	httpSrv := newProfileTestServer(t, profile, http.StatusOK)
	defer httpSrv.Close()

	for _, method := range []string{http.MethodGet, http.MethodHead} {
		t.Run(method, func(t *testing.T) {
			path := "/profile/" + profile.Handle
			var resp *http.Response
			var err error
			if method == http.MethodHead {
				resp, err = http.Head(httpSrv.URL + path)
			} else {
				resp, err = http.Get(httpSrv.URL + path)
			}
			if err != nil {
				t.Fatal(err)
			}
			defer resp.Body.Close()

			if resp.StatusCode != http.StatusOK {
				t.Fatalf("status %d, want 200", resp.StatusCode)
			}
			body, err := io.ReadAll(resp.Body)
			if err != nil {
				t.Fatal(err)
			}
			if method == http.MethodHead {
				if len(body) != 0 {
					t.Fatalf("HEAD body should be empty, got %d bytes", len(body))
				}
				return
			}
			if len(body) == 0 {
				t.Fatal("GET body should include rendered HTML")
			}
		})
	}
}

func TestWebProfile_HEADWhenProfileMissing(t *testing.T) {
	httpSrv := newProfileTestServer(t, nil, http.StatusNotFound)
	defer httpSrv.Close()

	resp, err := http.Head(httpSrv.URL + "/profile/nobody.bsky.social")
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()

	// WebProfile degrades to an empty shell instead of 404 when upstream fails.
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("status %d, want 200", resp.StatusCode)
	}
	body, err := io.ReadAll(resp.Body)
	if err != nil {
		t.Fatal(err)
	}
	if len(body) != 0 {
		t.Fatalf("HEAD body should be empty, got %d bytes", len(body))
	}
}