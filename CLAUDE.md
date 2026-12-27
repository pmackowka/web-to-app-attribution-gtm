# CLAUDE.md

> **Status od 2026-12-27: ZAMROŻONY.** Projekt jest ukończony i nie jest rozwijany. Niczego nie naprawiaj, nie aktualizuj i nie włączaj bez prośby właściciela. Nic nie uruchamia się z harmonogramu; workflow `CI` rusza tylko po pushu i pull requeście. Przywrócenie: niczego nie trzeba włączać, usuń tę notkę i zdanie o statusie z `README.md`.

Kontekst projektu dla kolejnych sesji. Opis mechanizmu: `README.md`, tagi i triggery w GTM: `gtm-diagram.md`, konfiguracja i mapowanie parametrów: sekcje w `gtm/attribution-link-rewriter.html`.

## Co to jest

`web-to-app-attribution-gtm` — tag GTM (Custom HTML), który zapamiętuje źródło ruchu na www (UTM, `gclid`/`dclid`/`fbclid`, referrer, GA client id) w cookie `_smsc` i na mobile przepisuje linki do App Store / Google Play / OneLink na AppsFlyer OneLink z parametrami kampanii. Cel: instalacja i zakup w aplikacji przypisane do kampanii, która przyprowadziła użytkownika na stronę. Rekonstrukcja wdrożenia z 2021 r., z poprawkami błędów i testami. Repozytorium publiczne na GitHubie (`pmackowka/web-to-app-attribution-gtm`, MIT).

Przewaga nad oficjalnym AppsFlyer Smart Script V2: pamięć źródła na 30 dni (last non-direct click) i wnioskowanie źródła z click id bez UTM. Oficjalny skrypt (2.5.0+) trzyma parametry wejścia w `localStorage` tylko 2 godziny.

## Komendy

```bash
npm test        # 44 testy, node:test, Node ≥ 22, zero zależności
npm run simulate  # regeneruje simulation/simulation.csv (ścieżki → parametry w AppsFlyer)
```

## Struktura i zasady

- `gtm/attribution-link-rewriter.html` — jedyne źródło logiki. **ES5** (bez `let`/`const`/strzałek/template stringów), bo trafia 1:1 do tagu Custom HTML w GTM. Cztery obiekty: `helper`, `parser`, `saver`, `generator`; konfiguracja w sekcji `KONFIGURACJA` na górze pliku.
- `gtm/mobile-app-banner-observer.html` — wypycha `mobile_app_banner` do dataLayer, gdy baner pojawi się po DOM Ready.
- `test/harness.js` — uruchamia tag w `vm` na atrapie przeglądarki (cookie jar z domenami i public suffix, localStorage, `<a>` jako parser URL). Testy nadpisują zmienne konfiguracyjne regexem `var X = …;` — **zmiana nazwy zmiennej w KONFIGURACJI = zmiana w testach**.
- `sql/` — BigQuery na eksporcie AppsFlyer; placeholdery `your-project`, `appsflyer_brand_a/b`. **Zapytanie nie było uruchomione na danych.**
- Nazwy w przykładach: marki `brand_a` / `brand_b`, domeny `example-shop.pl` / `example-outlet.pl`, źródła `retargeting_a`, `display_a`, `webpush_a`, `partner_a…c`.
- Kod i nazwy po angielsku, komentarze i dokumentacja po polsku. Poprawki względem pierwotnej wersji oznaczone w kodzie komentarzem `FIX:`.

## Twarde ograniczenia

- **Żadnych nazw klientów, byłych pracodawców, agencji, sieci z realnych wdrożeń, domen, ID aplikacji, OneLinków, projektów BigQuery ani identyfikatorów GA** — w kodzie, README, testach, opisie repo i commitach. Przykłady zawsze fikcyjne.
- Zgoda: oba tagi tylko przy `ad_storage` i `analytics_storage` (ustawienie po stronie GTM, opis w README).
- Commity: prefiks Conventional Commits (`feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `ci:`, `build:`, `chore:`, `perf:`, `revert:`) + opis po polsku w trybie rozkazującym, ≤ 72 znaki.
- Push na GitHub tylko na wyraźne polecenie. W przejściu plik po pliku (`WZORZEC-OUTPUTU.md`) każde „dalej” oznacza commit skończonego pliku i push.

## Następna iteracja

1. Obsługa `gbraid`/`wbraid` w `parser.parseClickID`.
2. Wariant hybrydowy: `parser` + `saver` z tego repo jako źródło danych dla oficjalnego `AF_SMART_SCRIPT.generateOneLinkURL` zamiast własnego `generator`.
3. Wydzielenie logiki do `src/` z buildem do `gtm/` (wzorzec z `affiliate-last-click-gtm`), żeby testy importowały moduł zamiast parsować HTML.
