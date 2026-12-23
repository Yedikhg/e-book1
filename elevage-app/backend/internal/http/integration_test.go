package http

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/yedikhg/elevage-app/internal/service"
	"github.com/yedikhg/elevage-app/internal/store"
)

func TestPrivateByDefault(t *testing.T) {
	t.Setenv("ELEVAGE_DEMO", "")
	t.Setenv("ELEVAGE_ACCESS_TOKEN", "")
	h := New(nil, slog.New(slog.NewTextHandler(io.Discard, nil))).Routes()
	w := httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest("POST", "/api/arrivages", strings.NewReader("{}")))
	if w.Code != 401 {
		t.Fatalf("unauthenticated data access: %d", w.Code)
	}
}
func fixture(t *testing.T) (*Handler, *store.DB) { return fixtureDatabase(t, true) }
func fixtureDatabase(t *testing.T, withLot bool) (*Handler, *store.DB) {
	t.Helper()
	dsn := os.Getenv("ELEVAGE_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("ELEVAGE_TEST_DATABASE_URL not set")
	}
	u, err := url.Parse(dsn)
	if err != nil || (u.Hostname() != "127.0.0.1" && u.Hostname() != "localhost") {
		t.Fatal("integration tests require local database")
	}
	root, err := sql.Open("postgres", dsn)
	if err != nil {
		t.Fatal(err)
	}
	schema := fmt.Sprintf("audit_%d", time.Now().UnixNano())
	if _, err = root.Exec("CREATE SCHEMA " + schema); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { root.Exec("DROP SCHEMA " + schema + " CASCADE"); root.Close() })
	q := u.Query()
	q.Set("search_path", schema)
	u.RawQuery = q.Encode()
	db, err := store.New(u.String())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })
	files, _ := filepath.Glob("../../migrations/*.sql")
	if len(files) == 0 {
		t.Fatal("missing migrations")
	}
	for _, f := range files {
		b, err := os.ReadFile(f)
		if err != nil {
			t.Fatal(err)
		}
		if _, err = db.DB().Exec(string(b)); err != nil {
			t.Fatalf("%s: %v", f, err)
		}
	}
	t.Setenv("ELEVAGE_DEMO", "true")
	t.Setenv("ELEVAGE_ACCESS_TOKEN", "")
	if withLot {
		if _, err = db.DB().Exec("INSERT INTO arrivages (id,recu_le,effectif_initial,prix_unitaire_cts) VALUES(777,CURRENT_DATE,10,100); INSERT INTO parts VALUES(777,1,10)"); err != nil {
			t.Fatal(err)
		}
	}
	return New(service.New(db), slog.New(slog.NewTextHandler(io.Discard, nil))), db
}
func postAPI(h *Handler, path, body, key string) *httptest.ResponseRecorder {
	w := httptest.NewRecorder()
	r := httptest.NewRequest("POST", path, strings.NewReader(body))
	r.Header.Set("Content-Type", "application/json")
	r.Header.Set("Idempotency-Key", key)
	h.Routes().ServeHTTP(w, r)
	return w
}
func sale(t *testing.T, h *Handler, body, key string) int64 {
	t.Helper()
	w := postAPI(h, "/api/arrivages/777/ventes", body, key)
	if w.Code != 201 {
		t.Fatalf("sale: %d %s", w.Code, w.Body.String())
	}
	var r struct {
		ID int64 `json:"vente_id"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &r); err != nil || r.ID < 1 {
		t.Fatalf("sale response: %s %v", w.Body.String(), err)
	}
	return r.ID
}
func TestRecordedSaleAndPaymentMetadata(t *testing.T) {
	h, db := fixture(t)
	id := sale(t, h, `{"nombre":1,"prix_unitaire_cts":100,"date_vente":"2026-10-02","notes":"audit note"}`, "sale-meta")
	var date, notes string
	if err := db.DB().QueryRow("SELECT m.survenu_le::text,v.notes FROM ventes v JOIN mouvements m ON m.id=v.mouvement_id WHERE v.id=$1", id).Scan(&date, &notes); err != nil {
		t.Fatal(err)
	}
	if date != "2026-10-02" || notes != "audit note" {
		t.Fatalf("sale metadata %q %q", date, notes)
	}
	w := postAPI(h, fmt.Sprintf("/api/ventes/%d/paiements", id), `{"montant_cts":50,"mode_paiement":"mobile_money","reference":"sample"}`, "payment-meta")
	if w.Code != 201 {
		t.Fatalf("payment %d %s", w.Code, w.Body.String())
	}
	var mode, ref string
	if err := db.DB().QueryRow("SELECT mode_paiement,reference FROM paiements WHERE vente_id=$1", id).Scan(&mode, &ref); err != nil {
		t.Fatal(err)
	}
	if mode != "mobile_money" || ref != "sample" {
		t.Fatalf("payment %q %q", mode, ref)
	}
}
func TestSaleRetryIsIdempotent(t *testing.T) {
	h, db := fixture(t)
	body := `{"nombre":1,"prix_unitaire_cts":100}`
	first := sale(t, h, body, "same-sale")
	second := sale(t, h, body, "same-sale")
	if first != second {
		t.Fatalf("retry recorded new sale: %d %d", first, second)
	}
	w := postAPI(h, "/api/arrivages/777/ventes", `{"nombre":2,"prix_unitaire_cts":100}`, "same-sale")
	if w.Code != 409 {
		t.Fatalf("conflicting replay: %d", w.Code)
	}
	var stock int
	if err := db.DB().QueryRow("SELECT vivantes FROM effectif_courant WHERE arrivage_id=777").Scan(&stock); err != nil || stock != 9 {
		t.Fatalf("stock %d %v", stock, err)
	}
}
func concurrent(t *testing.T, h *Handler, path, body string, n int) {
	t.Helper()
	start := make(chan struct{})
	var wg sync.WaitGroup
	statuses := make(chan int, n)
	for i := 0; i < n; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			<-start
			statuses <- postAPI(h, path, body, fmt.Sprintf("op-%d", i)).Code
		}(i)
	}
	close(start)
	wg.Wait()
	close(statuses)
	accepted := 0
	for s := range statuses {
		if s == 201 {
			accepted++
		} else if s != 422 {
			t.Errorf("unexpected status %d", s)
		}
	}
	if accepted != 1 {
		t.Fatalf("expected one accepted write, got %d", accepted)
	}
}
func TestConcurrentStock(t *testing.T) {
	h, db := fixture(t)
	concurrent(t, h, "/api/arrivages/777/ventes", `{"nombre":6,"prix_unitaire_cts":100}`, 12)
	var stock int
	if err := db.DB().QueryRow("SELECT vivantes FROM effectif_courant WHERE arrivage_id=777").Scan(&stock); err != nil || stock != 4 {
		t.Fatalf("stock %d %v", stock, err)
	}
}
func TestConcurrentPayments(t *testing.T) {
	h, db := fixture(t)
	id := sale(t, h, `{"nombre":1,"prix_unitaire_cts":100}`, "sale")
	concurrent(t, h, fmt.Sprintf("/api/ventes/%d/paiements", id), `{"montant_cts":60,"mode_paiement":"especes"}`, 12)
	var due int
	if err := db.DB().QueryRow("SELECT reste_cts FROM reste_a_payer WHERE vente_id=$1", id).Scan(&due); err != nil || due != 40 {
		t.Fatalf("due %d %v", due, err)
	}
}
func TestHealthDetectsDatabaseFailure(t *testing.T) {
	h, db := fixture(t)
	db.Close()
	w := httptest.NewRecorder()
	h.Routes().ServeHTTP(w, httptest.NewRequest("GET", "/api/sante", nil))
	if w.Code != 503 {
		t.Fatalf("health with closed DB: %d", w.Code)
	}
}
func TestCashSaleRecordsPayment(t *testing.T) {
	h, db := fixture(t)
	id := sale(t, h, `{"nombre":1,"prix_unitaire_cts":100,"est_credit":false}`, "cash-sale")
	var due int
	var mode string
	if err := db.DB().QueryRow("SELECT r.reste_cts,p.mode_paiement FROM reste_a_payer r JOIN paiements p ON p.vente_id=r.vente_id WHERE r.vente_id=$1", id).Scan(&due, &mode); err != nil || due != 0 || mode != "especes" {
		t.Fatalf("cash due %d mode %s err %v", due, mode, err)
	}
}
func TestDemoCannotChangePINOrSendPhone(t *testing.T) {
	h, _ := fixture(t)
	if w := postAPI(h, "/api/utilisateurs/moi/pin", `{"ancien_pin":"0000","nouveau_pin":"1111"}`, "pin"); w.Code != 403 {
		t.Fatalf("demo PIN: %d", w.Code)
	}
	if w := postAPI(h, "/api/clients", `{"nom":"Client fictif","telephone":"000000000"}`, "phone"); w.Code != 422 {
		t.Fatalf("demo phone: %d", w.Code)
	}
}
func TestPrivateTokenAndOrigin(t *testing.T) {
	t.Setenv("ELEVAGE_DEMO", "false")
	t.Setenv("ELEVAGE_ACCESS_TOKEN", strings.Repeat("a", 32))
	h := New(nil, slog.New(slog.NewTextHandler(io.Discard, nil))).Routes()
	for _, tc := range []struct {
		token, origin, user string
		status              int
	}{
		{"", "", "", 401},
		{strings.Repeat("a", 32), "https://untrusted.invalid", "", 403},
		{strings.Repeat("a", 32), "", "2", 401},
		{strings.Repeat("a", 32), "", "1", 400}, // valid access reaches idempotency validation
	} {
		w := httptest.NewRecorder()
		r := httptest.NewRequest("POST", "/api/arrivages", strings.NewReader("{}"))
		if tc.token != "" {
			r.Header.Set("Authorization", "Bearer "+tc.token)
		}
		if tc.origin != "" {
			r.Header.Set("Origin", tc.origin)
		}
		if tc.user != "" {
			r.Header.Set("X-User-ID", tc.user)
		}
		h.ServeHTTP(w, r)
		if w.Code != tc.status {
			t.Errorf("expected %d,got %d", tc.status, w.Code)
		}
	}
}

func TestDemoSeedRefusesExistingUnmarkedData(t *testing.T) {
	_, db := fixture(t)
	if err := db.SeedDemo(context.Background()); err == nil {
		t.Fatal("existing unmarked database was marked public")
	}
}
func TestFreshDemoSeedSupportsReadAndWrite(t *testing.T) {
	h, db := fixtureDatabase(t, false)
	if err := db.SeedDemo(context.Background()); err != nil {
		t.Fatal(err)
	}
	if err := db.SeedDemo(context.Background()); err != nil {
		t.Fatal(err)
	}
	if err := db.VerifyDemo(context.Background()); err != nil {
		t.Fatal(err)
	}
	var stock, count int
	if err := db.DB().QueryRow("SELECT COUNT(*),COALESCE(SUM(vivantes),0) FROM effectif_courant").Scan(&count, &stock); err != nil || count != 1 || stock != 96 {
		t.Fatalf("demo seed count=%d stock=%d err=%v", count, stock, err)
	}
	if w := postAPI(h, "/api/arrivages/1/ventes", `{"nombre":2,"prix_unitaire_cts":100,"est_credit":false}`, "demo-write"); w.Code != 201 {
		t.Fatalf("demo sale %d %s", w.Code, w.Body.String())
	}
}
func TestInvalidInputRejectedWithoutSQLDetails(t *testing.T) {
	h, db := fixture(t)
	cases := []struct{ path, body string }{
		{"/api/arrivages/777/ventes", `{"nombre":1,"prix_unitaire_cts":100,"est_credit":true,"client_id":-1}`},
		{"/api/arrivages/777/ventes", `{"nombre":1,"prix_unitaire_cts":100,"date_vente":"2099-12-31"}`},
		{"/api/arrivages", `{"effectif_initial":0,"prix_unitaire_cts":100,"parts":[]}`},
		{"/api/arrivages", `{"effectif_initial":5,"prix_unitaire_cts":-1,"parts":[{"proprietaire_id":1,"effectif":5}]}`},
	}
	for i, c := range cases {
		w := postAPI(h, c.path, c.body, fmt.Sprintf("bad-%d", i))
		if w.Code != 422 {
			t.Errorf("invalid input %d got %d %s", i, w.Code, w.Body.String())
		}
		if strings.Contains(w.Body.String(), "pq:") {
			t.Fatal("leaked DB error")
		}
	}
	var count int
	if err := db.DB().QueryRow("SELECT COUNT(*) FROM ventes").Scan(&count); err != nil || count != 0 {
		t.Fatalf("invalid sale count=%d err=%v", count, err)
	}
}
