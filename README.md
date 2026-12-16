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

## Weryfikacja

Kolejność pracy po zmianie w `simulation/scenarios.js` albo `simulation/simulate.js`:

```bash
# 1. Zmień simulation/scenarios.js (ścieżki użytkownika) albo simulation/simulate.js (budowa tabeli)

# 2. Przepuść ścieżki przez tag i wygeneruj na nowo simulation/simulation.csv
npm run simulate

# 3. Sprawdź, czy w wyniku zmieniło się tylko to, czego się spodziewasz
#    (test nie wyłapie błędu w simulate.js, bo porównuje CSV z wynikiem tego samego skryptu)
git diff simulation/simulation.csv

# 4. Sprawdź tag i aktualność CSV (to samo uruchamia CI)
npm test

# 5. Zacommituj kod razem z CSV (bez CSV CI będzie czerwone)
git add simulation/
git commit -m "feat: opis zmiany"

# 6. Wypchnij (CI nie generuje CSV, tylko go sprawdza)
git push
```

Wynik symulacji ([`simulation/simulation.csv`](simulation/simulation.csv)): ścieżka użytkownika, adres lądowania i to, co trafia do AppsFlyera.

![Wynik symulacji: ścieżki użytkownika, adres lądowania, media source i campaign w wersjach v1 i v2](docs/img/simulation-results.png)

- **Debug w przeglądarce:** `window.__smartscript.saver.getTrafficData(location.href, document.referrer, "cookie", true)`.
- **BigQuery:** `sql/smartscript_installs_check.sql` liczy instalacje z `af_channel = 'af_web_smartscript'`; zapytanie nie było uruchomione na danych, zrób dry-run.
- Symulacja pokazuje tylko link wychodzący ze strony, nie to, czy AppsFlyer przypisze instalację.

## Ciasteczka

| Cookie | Kto tworzy | Jak długo żyje | Przykładowa wartość | Po co (co przechowuje) |
|---|---|---|---|---|
| `_ga` | Google tag (GA4), Attribution Link Rewriter tylko czyta | ustala GA | `GA1.1.1234567890.1700000000` | identyfikator przeglądarki, z niego `cid` i `af_sub4` |
| `_smtd` | Attribution Link Rewriter | kasowane od razu | `1` | test, na jakiej domenie da się ustawić cookie |
| `_smsess` | Attribution Link Rewriter | do końca sesji przeglądarki | `true` | flaga „źródło tej sesji już odczytane” |
| `_smsc` | Attribution Link Rewriter | 30 dni | `%7B%22source%22%3A%22google%22…` (zakodowany JSON) | zapamiętane źródło ruchu |

Gdy `_ga` nie istnieje w chwili zapisu, tag doczytuje `cid` przy następnym uruchomieniu.

## Ograniczenia

- **`gbraid`/`wbraid`:** Google Ads na iOS często przekazuje je zamiast `gclid`. Tag ich nie obsługuje, więc wizyta bez UTM wygląda jak `google / organic` albo `direct`.
- **Limit `pid`:** tag ucina do 50 znaków, dokumentacja AppsFlyer podaje 150 (niezweryfikowane na stronie źródłowej).

Dokumentacja: [Smart Script V2](https://dev.appsflyer.com/hc/docs/dl_smart_script_v2), [parametry atrybucji AppsFlyer](https://support.appsflyer.com/hc/en-us/articles/207447163).
