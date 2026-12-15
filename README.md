# web-to-app-attribution-gtm

[![CI](https://github.com/pmackowka/web-to-app-attribution-gtm/actions/workflows/ci.yml/badge.svg)](https://github.com/pmackowka/web-to-app-attribution-gtm/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/github/license/pmackowka/web-to-app-attribution-gtm)](LICENSE)

Dwa tagi Google Tag Managera (Custom HTML), które zapamiętują źródło ruchu na stronie www (UTM, `gclid`/`dclid`/`fbclid`, referrer, GA client id) i dokładają je do linków do aplikacji, czyli do AppsFlyer OneLink. Instalacja i zakup w aplikacji trafiają wtedy do kampanii, która przyprowadziła użytkownika na stronę. Bez tego AppsFlyer widzi taką instalację jako ruch „z www” albo organic.

## Co dzieje się w GTM

| Tag | Trigger i wariant odpalenia | Co skrypt robi przy tym odpaleniu |
|---|---|---|
| `Attribution Link Rewriter` | `DOM Ready - All Pages` (1. uruchomienie) | Czyta URL, referrer i `_ga`, zapisuje źródło w `_smsc` (direct go nie nadpisuje) i przepisuje na OneLink linki do sklepu, które już są w DOM. Na desktopie nic nie robi. |
| | `Custom Event - mobile_app_banner`, pierwszy event (pojawił się baner) | Źródła już nie ustala od nowa: czyta zapisane `_smsc` (przy wejściu z UTM albo click id zapisuje te same dane jeszcze raz). Przepisuje linki, które doszły wraz z banerem. |
| | `Custom Event - mobile_app_banner`, kolejne eventy (dopisany link w banerze) | To samo co wyżej: czyta `_smsc` i przepisuje linki, także nowy. Linki przepisane wcześniej zostają bez zmian. |
| `Mobile App Banner Observer` | `DOM Ready - All Pages`, baner już jest w DOM | Od razu wysyła `mobile_app_banner`, a potem obserwuje stronę do 30 s od `DOM Ready`. |
| | `DOM Ready - All Pages`, banera jeszcze nie ma | Obserwuje stronę do 30 s i wysyła `mobile_app_banner`, gdy pojawi się baner albo link w istniejącym banerze. |
| | `DOM Ready - All Pages`, baner nie pojawił się w 30 s | Po 30 s rozłącza obserwatora i nic więcej nie robi, więc linki banera zostają bez parametrów. |

Żaden tag nie obsługuje kliknięcia. Rewriter wpisuje parametry w `href` z wyprzedzeniem, a klik to zwykłe przejście pod OneLink, wtedy AppsFlyer dostaje parametry z URL. Tag nie dokleja `deep_link_value`, więc ekran aplikacji po otwarciu zależy od konfiguracji OneLinka w AppsFlyerze.

Diagramy: [`gtm-diagram.md`](gtm-diagram.md) (tagi i triggery), [`uml-diagram.md`](uml-diagram.md) (cały przepływ do instalacji).

## Ten projekt a oficjalny Smart Script AppsFlyer

[OneLink Smart Script V2](https://dev.appsflyer.com/hc/docs/dl_smart_script_v2) pamięta krótko: od wersji 2.5.0 trzyma parametry wejścia w `localStorage` przez 2 godziny (sprawdzone w kodzie buildu 2.10.4). Ten projekt pamięta 30 dni, więc ścieżka „reklama → powrót direct po 3 dniach → baner” nadal trafia do reklamy. Daje też GA client id w `af_sub4` do zszycia web i app w BigQuery. Oficjalny skrypt ma za to m.in. QR kod dla desktopu. Dla nowego wdrożenia rozsądnie połączyć oba: oficjalny do budowy linku, a z tego repo `parser` + `saver` jako pamięć źródła.

## Ciasteczka

| Cookie | Kto tworzy | Jak długo żyje | Przykładowa wartość | Po co (co przechowuje) |
|---|---|---|---|---|
| `_ga` | Google tag (GA4), Attribution Link Rewriter tylko czyta | ustala GA | `GA1.1.1234567890.1700000000` | identyfikator przeglądarki, z niego `cid` i `af_sub4` |
| `_smtd` | Attribution Link Rewriter | kasowane od razu | `1` | test, na jakiej domenie da się ustawić cookie |
| `_smsess` | Attribution Link Rewriter | do końca sesji przeglądarki | `true` | flaga „źródło tej sesji już odczytane” |
| `_smsc` | Attribution Link Rewriter | 30 dni | `%7B%22source%22%3A%22google%22…` (zakodowany JSON) | zapamiętane źródło ruchu |

Gdy `_ga` nie istnieje w chwili zapisu, tag doczytuje `cid` przy następnym uruchomieniu.

## Konfiguracja i parametry

Zmienne w sekcji `KONFIGURACJA` na górze Rewritera: `testing`, `storage` (`"cookie"` albo `"localStorage"`), `cookieDays` (domyślnie 30), `version`, `isRetargeting` (`true` = ruch raportowany jako retargeting), `APPS`, `BRAND_HOSTS`.

Wybór źródła: last non-direct click jak w GA4, czyli direct nie nadpisuje zapisanego źródła. Nowe źródło jest odczytywane przy wejściu z zewnątrz: ruch płatny i z UTM zawsze, inny raz na sesję.

| Parametr OneLink | v1 | v2 (domyślnie) | v3 |
|---|---|---|---|
| `pid` | `af_smartscript` | `{source}` | grupa media source |
| `c` | `af_smartscript_campaign` | `{medium}\|{campaign}` | grupa media source |

Stałe we wszystkich wersjach: `af_ad` = `utm_content`, `af_keywords` = `utm_term`, `af_channel` = `af_web_smartscript`, `af_sub1` = źródło, `af_sub2` = `{medium}\|{campaign}`, `af_sub3` = click id (`gclid` > `dclid` > `fbclid`) albo `{ad}\|{keyword}`, `af_sub4` = GA client id. Bez UTM źródło wynika z click id lub referrera jak w Universal Analytics, np. `gclid` → `google / cpc`, referrer z Google → `google / organic`, brak referrera → `direct / (none)`.

## Weryfikacja

```bash
npm test           # tag uruchamiany w Node na atrapie przeglądarki, bez zależności
npm run simulate   # ścieżki użytkownika → parametry w AppsFlyer, wynik w simulation/simulation.csv
```

- **Debug w przeglądarce:** `window.__smartscript.saver.getTrafficData(location.href, document.referrer, "cookie", true)`.
- **BigQuery:** `sql/smartscript_installs_check.sql` liczy instalacje z `af_channel = 'af_web_smartscript'`; zapytanie nie było uruchomione na danych, zrób dry-run.
- Symulacja pokazuje tylko link wychodzący ze strony, nie to, czy AppsFlyer przypisze instalację.

## Ograniczenia

- **`gbraid`/`wbraid`:** Google Ads na iOS często przekazuje je zamiast `gclid`. Tag ich nie obsługuje, więc wizyta bez UTM wygląda jak `google / organic` albo `direct`.
- **Limit `pid`:** tag ucina do 50 znaków, dokumentacja AppsFlyer podaje 150 (niezweryfikowane na stronie źródłowej).

Dokumentacja: [Smart Script V2](https://dev.appsflyer.com/hc/docs/dl_smart_script_v2), [parametry atrybucji AppsFlyer](https://support.appsflyer.com/hc/en-us/articles/207447163).
