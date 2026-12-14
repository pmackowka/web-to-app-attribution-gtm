# Diagram sekwencji UML: źródło z www → instalacja w aplikacji

Opis mechanizmu i konfiguracji: [README](README.md).

## Dwa etapy atrybucji

```mermaid
---
config:
  themeVariables:
    fontSize: 12px
  flowchart:
    nodeSpacing: 20
    rankSpacing: 25
    padding: 6
---
flowchart LR
    M1(["$ npm test<br/>sprawdza tag bez przeglądarki"]):::tool
    M2(["$ npm run simulate<br/>liczy ścieżki do CSV"]):::tool

    TAG["smart-script.html<br/>tag sprawdzany w Node"]:::own

    subgraph E1["ETAP 1: strona www zapamiętuje źródło"]
        URL["wejście na stronę<br/>UTM, click id, referrer"]:::site --> PA["parser<br/>rozpoznaje źródło"]:::own
        PA --> SA["saver<br/>wybiera wg modelu atrybucji"]:::own
        SA --> CK["cookie _smsc<br/>30 dni"]:::site
    end

    subgraph E2["ETAP 2: źródło przechodzi do aplikacji"]
        GEN["generator<br/>zmienia link banera na OneLink"]:::own --> CL["klik w baner"]:::site
        CL --> OL["AppsFlyer OneLink<br/>drugi system"]:::tool
        OL --> APP["sklep, instalacja,<br/>aplikacja"]:::tool
        APP --> BQ["BigQuery<br/>raw data AppsFlyer"]:::tool
    end

    M1 --> TAG
    M2 --> TAG
    TAG --> E1
    CK -->|zapisane źródło| GEN

    classDef tool fill:#2196f340,stroke:#2196f3
    classDef own fill:#4caf5040,stroke:#4caf50
    classDef site fill:#f4433640,stroke:#f44336
```

Kolory: 🟦 komenda i systemy zewnętrzne, 🟩 ten projekt, 🟥 strona i przeglądarka.

## Scenariusz krok po kroku

Przykład: użytkownik telefonu wchodzi z reklamy, klika baner „Pobierz aplikację” i instaluje aplikację.

Druga linia przy strzałce: [plik · funkcja albo narzędzie], które wykonują ten krok.

| Trigger w GTM | Event w dataLayer | Kiedy odpala | Co uruchamia |
|---|---|---|---|
| `Initialization - All Pages` | `gtm.init` | na początku odsłony | 🟧 Google tag (GA4): `page_view` i `_ga` |
| `DOM Ready` | `gtm.dom` | gdy DOM jest gotowy | 🟩 Smart Script i listener banera |
| Custom Event `page` | `page` | wirtualna odsłona w SPA | 🟩 Smart Script |
| Custom Event `mobile_app_banner` | `mobile_app_banner` | baner pojawił się na stronie | 🟩 Smart Script drugi raz |

<sub>Trigger to reguła w GTM, event to sygnał w dataLayer. `Initialization`, `DOM Ready` (typ Page View) są wbudowane, a ich eventy wysyła sam GTM. `page` i `mobile_app_banner` to Custom Event przez `dataLayer.push`: pierwszy z kodu strony (SPA), drugi z naszego listenera. Google tag nie jest częścią tego repo, to typowa konfiguracja GA4 na stronie.</sub>

```mermaid
sequenceDiagram
    autonumber
    box rgba(244,67,54,0.25) przeglądarka
        actor U as Użytkownik<br/>telefon
        participant W as strona www<br/>DOM
    end
    box rgba(33,150,243,0.25) narzędzie
        participant G as GTM<br/>odpala tagi
    end
    box rgba(255,152,0,0.25) tag spoza projektu
        participant GA as Google tag<br/>GA4
    end
    box rgba(76,175,80,0.25) nasze tagi Custom HTML
        participant L as banner<br/>listener
        participant S as Smart Script<br/>parser, saver, generator
    end
    box rgba(244,67,54,0.25) przeglądarka
        participant C as cookies<br/>_ga, _smtd, _smsess, _smsc
    end
    box rgba(33,150,243,0.25) drugi system
        participant AF as AppsFlyer<br/>OneLink i atrybucja
        participant APP as sklep i aplikacja<br/>SDK AppsFlyer
        participant BQ as BigQuery<br/>raw data
    end

    U->>W: wejście z reklamy (UTM albo gclid)<br/>[przeglądarka]
    rect rgba(255,152,0,0.25)
        G->>GA: 🟧 event gtm.init<br/>[trigger Initialization - All Pages]
        GA->>C: 🟧 utwórz _ga (identyfikator przeglądarki w GA)<br/>[Google tag]
        GA->>GA: 🟧 wyślij page_view do GA4<br/>[Google tag]
    end
    Note over G,S: nasze tagi tylko przy zgodzie ad_storage i analytics_storage
    rect rgba(76,175,80,0.25)
        G->>S: 🟩 event gtm.dom<br/>[trigger DOM Ready · smart-script.html]
        G->>L: 🟩 event gtm.dom<br/>[trigger DOM Ready · mobile-app-banner-listener.html]
    end
    S->>C: utwórz i od razu skasuj _smtd (test domeny dla cookie)<br/>[helper.topDomain]
    Note over S,C: dalej tylko na telefonie, desktop kończy na _smtd
    S->>C: utwórz _smsess (źródło tej sesji już odczytane)<br/>[parser.isOutsideTraffic]
    S->>S: rozpoznaj źródło ruchu<br/>[parser.getData]
    C-->>S: GA client id z _ga i poprzednie źródło z _smsc<br/>[parser.getClientID, saver.getStoredValue]
    S->>C: utwórz albo nadpisz _smsc (źródło ruchu, 30 dni)<br/>[saver.pickCorrectData, saver.storeValue]
    Note over S,C: model domyślny lastClick nadpisze kampanię także późniejszym wejściem direct
    S->>W: podmień linki do sklepów na OneLink<br/>[generator.generateUrl]

    opt baner dorysowany po DOM Ready
        rect rgba(76,175,80,0.25)
            L->>G: 🟩 event mobile_app_banner (dataLayer.push)<br/>[MutationObserver]
            G->>S: 🟩 uruchom tag jeszcze raz<br/>[trigger Custom Event]
        end
    end

    rect rgba(33,150,243,0.25)
        U->>AF: klik „Pobierz aplikację”: pid, c, af_sub1–4<br/>[link OneLink]
    end
    Note over U,AF: tu dane ze strony przechodzą do drugiego systemu
    AF->>APP: przekierowanie do sklepu<br/>[OneLink]
    U->>APP: instalacja i pierwsze otwarcie<br/>[App Store, Google Play]
    APP->>AF: install<br/>[SDK AppsFlyer]
    AF->>AF: dopasuj instalację do kliknięcia<br/>[atrybucja AppsFlyer]
    APP->>AF: zakup w aplikacji<br/>[SDK AppsFlyer]
    AF->>BQ: media_source, campaign, af_sub1–4<br/>[Data Locker albo Push API]
    Note over BQ: af_sub4 = GA client id, łączy web i app
```

Kolory: 🟧 gotowy tag GA4 (spoza projektu), 🟩 nasze tagi Custom HTML, 🟦 GTM i drugi system, 🟥 przeglądarka.

## Ciasteczka

| Cookie | Kto tworzy | Krok | Jak długo żyje | Przykładowa wartość | Po co (co przechowuje) |
|---|---|---|---|---|---|
| `_ga` | 🟧 Google tag (GA4), nasz tag tylko czyta | 3 | ustala GA | `GA1.1.1234567890.1700000000` | identyfikator przeglądarki, z niego `cid` i `af_sub4` |
| `_smtd` | 🟩 `helper.topDomain` | 7 | kasowane od razu | `1` | test, na jakiej domenie da się ustawić cookie |
| `_smsess` | 🟩 `parser.isOutsideTraffic` | 8 | do końca sesji przeglądarki | `true` | flaga „źródło tej sesji już odczytane” |
| `_smsc` | 🟩 `saver.storeValue` | 11 | 30 dni | `{"source":"google","medium":"cpc",…}` | zapamiętane źródło ruchu |

Gdy `_ga` nie istnieje w chwili zapisu, `cid` w `_smsc` zostaje pusty aż do następnego wejścia z zewnątrz.

## Elementy

| Element | Co to jest (w dbt) | Co robi na diagramie | Jego kroki |
|---|---|---|---|
| 🟦 **GTM** | narzędzie (`dbt run` z harmonogramu) | Odpala tagi na triggerach, pilnuje zgód. | 2, 5, 6, 14 |
| 🟧 Google tag (GA4) | gotowy tag spoza projektu (pakiet z zewnątrz) | Wysyła `page_view` i tworzy `_ga`. | 2–4 |
| 🟩 banner listener | własny kod (sensor w Airflow) | Czeka na baner i zgłasza go do GTM. | 6, 13 |
| 🟩 `parser` | własny kod (model `stg_`) | Zamienia URL i referrer na uporządkowane źródło. | 8–10 |
| 🟩 `saver` | własny kod (model incremental) | Decyduje, czy nowe źródło nadpisze stare. | 10, 11 |
| 🟩 `generator` | własny kod (model mart) | Buduje link OneLink z parametrami. | 12, 14 |
| 🟥 cookie `_smsc` | pamięć (tabela z jednym wierszem) | Trzyma źródło między wizytami. | 10, 11 |
| 🟦 **AppsFlyer** | drugi system (odbiorca danych) | Przyjmuje klik i przypisuje mu instalację oraz zakup. | 15–21 |

## Do czego służą pliki

| Plik | Do czego służy |
|---|---|
| `gtm/smart-script.html` | Tag główny: `parser`, `saver`, `generator` i konfiguracja. |
| `gtm/mobile-app-banner-listener.html` | Zgłasza baner, który pojawił się po DOM Ready. |
| `test/harness.js` | Atrapa przeglądarki, w której tag działa w Node. |
| `test/smart-script.test.js` | Testuje parser, modele atrybucji i budowę linku. |
| `test/simulation.test.js` | Pilnuje, żeby CSV z symulacji był aktualny. |
| `simulation/scenarios.js` | Ścieżki użytkownika do symulacji. |
| `simulation/simulate.js` | Liczy, jakie parametry dostanie AppsFlyer, i zapisuje CSV. |
| `sql/smartscript_installs_check.sql` | Sprawdza w BigQuery instalacje z przepisanych linków. |
