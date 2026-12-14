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

| Trigger w GTM | Kiedy odpala | Co uruchamia |
|---|---|---|
| `DOM Ready` | każda odsłona | Smart Script i listener banera |
| `page` | wirtualna odsłona w SPA | Smart Script |
| `mobile_app_banner` | baner pojawił się na stronie | Smart Script drugi raz |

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
    box rgba(76,175,80,0.25) własny kod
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
    Note over G: tag tylko przy zgodzie ad_storage i analytics_storage
    W->>G: DOM Ready<br/>[trigger · GTM]
    G->>C: utwórz _ga (identyfikator przeglądarki w GA)<br/>[osobny tag Google Analytics]
    G->>S: uruchom tag główny<br/>[smart-script.html · Custom HTML]
    S->>C: utwórz i od razu skasuj _smtd (test domeny dla cookie)<br/>[helper.topDomain]
    Note over S,C: dalej tylko na telefonie, desktop kończy na _smtd
    S->>C: utwórz _smsess (źródło tej sesji już odczytane)<br/>[parser.isOutsideTraffic]
    S->>S: rozpoznaj źródło ruchu<br/>[parser.getData]
    C-->>S: GA client id z _ga i poprzednie źródło z _smsc<br/>[parser.getClientID, saver.getStoredValue]
    S->>C: utwórz albo nadpisz _smsc (źródło ruchu, 30 dni)<br/>[saver.pickCorrectData, saver.storeValue]
    Note over S,C: model domyślny lastClick nadpisze kampanię także późniejszym wejściem direct
    S->>W: podmień linki do sklepów na OneLink<br/>[generator.generateUrl]

    opt baner dorysowany po DOM Ready
        L->>G: dataLayer.push mobile_app_banner<br/>[MutationObserver]
        G->>S: uruchom tag jeszcze raz<br/>[trigger mobile_app_banner · GTM]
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

Kolory: 🟦 narzędzie i drugi system, 🟩 własny kod, 🟥 przeglądarka.

## Ciasteczka

| Cookie | Kto tworzy | Krok | Jak długo żyje | Przykładowa wartość | Po co (co przechowuje) |
|---|---|---|---|---|---|
| `_ga` | Google Analytics, tag tylko czyta | 3 | ustala GA | `GA1.1.1234567890.1700000000` | identyfikator przeglądarki, z niego `cid` i `af_sub4` |
| `_smtd` | `helper.topDomain` | 5 | kasowane od razu | `1` | test, na jakiej domenie da się ustawić cookie |
| `_smsess` | `parser.isOutsideTraffic` | 6 | do końca sesji przeglądarki | `true` | flaga „źródło tej sesji już odczytane” |
| `_smsc` | `saver.storeValue` | 9 | 30 dni | `{"source":"google","medium":"cpc",…}` | zapamiętane źródło ruchu |

Gdy `_ga` nie istnieje w chwili zapisu, `cid` w `_smsc` zostaje pusty aż do następnego wejścia z zewnątrz.

## Elementy

| Element | Co to jest (w dbt) | Co robi na diagramie | Jego kroki |
|---|---|---|---|
| 🟦 **GTM** | narzędzie (`dbt run` z harmonogramu) | Odpala tagi na triggerach, pilnuje zgód. | 2–4, 12 |
| 🟩 banner listener | własny kod (sensor w Airflow) | Czeka na baner i zgłasza go do GTM. | 11 |
| 🟩 `parser` | własny kod (model `stg_`) | Zamienia URL i referrer na uporządkowane źródło. | 6–8 |
| 🟩 `saver` | własny kod (model incremental) | Decyduje, czy nowe źródło nadpisze stare. | 8, 9 |
| 🟩 `generator` | własny kod (model mart) | Buduje link OneLink z parametrami. | 10, 12 |
| 🟥 cookie `_smsc` | pamięć (tabela z jednym wierszem) | Trzyma źródło między wizytami. | 8, 9 |
| 🟦 **AppsFlyer** | drugi system (odbiorca danych) | Przyjmuje klik i przypisuje mu instalację oraz zakup. | 13–19 |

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
