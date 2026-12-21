package main

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/golang-jwt/jwt/v5"
)

func TestChatJoinLinkPreview(t *testing.T) {
	const secret = "chat-join-link-preview-test-secret"
	const method = "internal.bsky.group.getJoinLinkPreviews"
	chat := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost || r.URL.RequestURI() != "/xrpc/"+method {
			t.Errorf("unexpected request: %s %s", r.Method, r.URL.RequestURI())
		}
		if r.Header.Get("Content-Type") != "application/json" {
			t.Errorf("unexpected Content-Type: %s", r.Header.Get("Content-Type"))
		}
		var input struct {
			Codes []string `json:"codes"`
		}
		if err := json.NewDecoder(r.Body).Decode(&input); err != nil || len(input.Codes) != 1 || input.Codes[0] != "invite-code" {
			t.Errorf("unexpected request body: %+v: %v", input, err)
		}
		bearer, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
		if !ok {
			t.Error("missing bearer token")
		}
		claims := jwt.MapClaims{}
		token, err := jwt.ParseWithClaims(bearer, claims, func(*jwt.Token) (any, error) {
			return []byte(secret), nil
		}, jwt.WithValidMethods([]string{"HS256"}), jwt.WithIssuer("bapp"), jwt.WithAudience("chat"), jwt.WithExpirationRequired())
		if err != nil {
			t.Errorf("invalid Chat token: %v", err)
		} else if token.Header["typ"] != "internal+jwt" || claims["lxm"] != method {
			t.Error("unexpected Chat token type or method")
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = io.WriteString(w, `{"joinLinkPreviews":[{"$type":"chat.bsky.group.defs#joinLinkPreviewView","name":"Test group"}]}`)
	}))
	defer chat.Close()

	preview, err := newChatClient(chat.URL, secret).getJoinLinkPreview(t.Context(), "invite-code")
	if err != nil || preview == nil || preview.Name != "Test group" {
		t.Fatalf("unexpected preview: %+v: %v", preview, err)
	}
}
