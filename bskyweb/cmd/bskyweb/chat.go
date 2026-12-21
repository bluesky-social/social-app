package main

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/bluesky-social/indigo/util/cliutil"
	"github.com/bluesky-social/indigo/xrpc"
	"github.com/golang-jwt/jwt/v5"
)

const chatJoinLinkPreviewsNSID = "internal.bsky.group.getJoinLinkPreviews"

type chatClient struct {
	rpc    xrpc.Client
	secret []byte
}

type chatJoinLinkPreview struct {
	Type string `json:"$type"`
	Name string `json:"name"`
}

func newChatClient(host, secret string) *chatClient {
	if host == "" || secret == "" {
		return nil
	}
	httpClient := cliutil.NewHttpClient()
	httpClient.CheckRedirect = func(*http.Request, []*http.Request) error {
		return http.ErrUseLastResponse
	}
	return &chatClient{
		rpc: xrpc.Client{
			Client: httpClient,
			Host:   strings.TrimRight(host, "/"),
		},
		secret: []byte(secret),
	}
}

func (c *chatClient) getJoinLinkPreview(ctx context.Context, code string) (*chatJoinLinkPreview, error) {
	now := time.Now()
	token := jwt.NewWithClaims(jwt.SigningMethodHS256, jwt.MapClaims{
		"iss": "bapp",
		"aud": "chat",
		"lxm": chatJoinLinkPreviewsNSID,
		"iat": now.Unix(),
		"exp": now.Add(time.Minute).Unix(),
	})
	token.Header["typ"] = "internal+jwt"
	signed, err := token.SignedString(c.secret)
	if err != nil {
		return nil, fmt.Errorf("signing Chat internal token: %w", err)
	}

	rpc := c.rpc
	rpc.Headers = map[string]string{"Authorization": "Bearer " + signed}
	input := map[string][]string{"codes": {code}}
	var out struct {
		JoinLinkPreviews []chatJoinLinkPreview `json:"joinLinkPreviews"`
	}
	if err := rpc.Do(ctx, xrpc.Procedure, "application/json", chatJoinLinkPreviewsNSID, nil, input, &out); err != nil {
		return nil, err
	}
	if len(out.JoinLinkPreviews) == 0 || out.JoinLinkPreviews[0].Type != "chat.bsky.group.defs#joinLinkPreviewView" {
		return nil, nil
	}
	return &out.JoinLinkPreviews[0], nil
}
