# Struktura w Google Tag Managerze: tagi i triggery

Co trzeba utworzyć w kontenerze GTM, kiedy to się odpala i co robi. Przepływ źródła ruchu od strony do aplikacji: [uml-diagram.md](uml-diagram.md). Instalacja krok po kroku: [README](README.md).

Projekt zakłada zwykłą stronę wielostronicową (bez SPA), więc nie ma triggera dla wirtualnych odsłon.

## Diagram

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
    subgraph F1["1. Początek ładowania strony"]
        T1["TRIGGER<br/>Initialization - All Pages<br/>event gtm.init"]:::gtm --> TG["TAG Google tag GA4<br/>poza tym repo<br/>tworzy cookie _ga"]:::google
    end

    subgraph F2["2. DOM Ready: baner może jeszcze nie istnieć"]
        T2["TRIGGER<br/>DOM Ready<br/>event gtm.dom"]:::gtm
        TL["TAG Mobile App Banner Observer<br/>Custom HTML, wymaga zgody<br/>czeka do 30 s na baner<br/>o kliknięciu nic nie wie"]:::own
        TS1["TAG Attribution Link Rewriter, 1. uruchomienie<br/>Custom HTML, wymaga zgody<br/>czyta URL, referrer, _smsc, _ga<br/>zapisuje źródło w _smsc"]:::own
        T2 --> TL
        T2 --> TS1
    end

    subgraph F3["3. Baner pojawia się na stronie"]
        T3["TRIGGER<br/>Custom Event<br/>mobile_app_banner"]:::gtm --> TS2["TAG Attribution Link Rewriter, 2. uruchomienie<br/>czyta zapisane _smsc<br/>przepisuje linki banera"]:::own
    end

    subgraph F4["4. Użytkownik klika"]
        LK["linki do sklepu<br/>zamienione na OneLink"]:::site -->|klik| AF["AppsFlyer OneLink<br/>przekierowanie do sklepu<br/>nasze tagi już nie działają"]:::ext
    end

    TG -.->|_ga czytane| TS1
    TL -->|dataLayer.push| T3
    TS1 -->|linki już na stronie| LK
    TS2 -->|linki banera| LK

    classDef gtm fill:#2196f340,stroke:#2196f3
    classDef google fill:#ff980040,stroke:#ff9800
    classDef own fill:#4caf5040,stroke:#4caf50
    classDef site fill:#f4433640,stroke:#f44336
    classDef ext fill:#9e9e9e40,stroke:#9e9e9e
```

Czytaj od lewej do prawej: to przebieg idealny, w którym wszystko się udaje. Kolory: 🟦 trigger w GTM, 🟧 Google tag (nie jest częścią repo), 🟩 nasze tagi Custom HTML, 🟥 skutek na stronie, ⬜ system zewnętrzny. Linia przerywana to odczyt, nie zapis. Kliknięcia nie obsługuje żaden tag: to zwykłe przejście pod adres, który Attribution Link Rewriter wpisał wcześniej w `href`.

## Triggery

| Trigger w GTM | Typ | Event | Kiedy odpala |
|---|---|---|---|
| `Initialization - All Pages` | wbudowany | `gtm.init` | na samym początku ładowania strony, przed wszystkimi innymi tagami |
| `DOM Ready` | Page View | `gtm.dom` | gdy przeglądarka zbuduje DOM strony, ale baner „Pobierz aplikację” może jeszcze nie istnieć |
| `mobile_app_banner` | Custom Event | `mobile_app_banner` | gdy observer wykryje baner i sam wyśle ten event do dataLayer |

Pierwsze dwa wysyła sam GTM. Trzeci powstaje tylko dzięki `dataLayer.push` z naszego observera, więc bez tagu Observer nigdy nie odpali.

## Tagi

| Tag | Typ | Treść z | Trigger | Co robi | Po co |
|---|---|---|---|---|---|
| `Google tag` | konfiguracja GA4 | poza repo | `Initialization - All Pages` | ładuje GA4 i tworzy cookie `_ga` | Attribution Link Rewriter potrzebuje GA client id, a wcześniejsze utworzenie `_ga` daje mu je już przy pierwszym uruchomieniu |
| `Mobile App Banner Observer` | Custom HTML | `gtm/mobile-app-banner-observer.html` | `DOM Ready` | sprawdza, czy baner już jest w DOM; jeśli nie, czeka do 30 s, aż się pojawi, i wtedy wysyła `mobile_app_banner` | baner renderuje się asynchronicznie, więc przy `DOM Ready` Attribution Link Rewriter nie widzi jeszcze jego linków |
| `Attribution Link Rewriter` | Custom HTML | `gtm/attribution-link-rewriter.html` | `DOM Ready` i `mobile_app_banner` | czyta UTM, click id i referrer, zapisuje źródło w `_smsc` i na urządzeniu mobilnym przepisuje linki do sklepu na OneLink z parametrami kampanii | to jest cały mechanizm: instalacja i zakup w aplikacji trafiają do kampanii, która przyprowadziła użytkownika na stronę |

Attribution Link Rewriter odpala się dwa razy na stronie z banerem: raz na `DOM Ready` (linki, które już są) i drugi raz po `mobile_app_banner` (linki z banera). Drugie uruchomienie nie zmienia źródła: wejście z UTM albo click id zapisuje te same dane, a wejście bez oznaczeń jest już policzone w cookie `_smsess`.

## Zgody

Oba nasze tagi mają w *Consent Settings* ustawione *Require additional consent for tag to fire* na `ad_storage` i `analytics_storage`, bo ustawiają cookie i czytają `_ga`. Google tag nie potrzebuje tego ustawienia, bo ma wbudowane sprawdzanie zgód ([Google: Unblock Google tags when using consent mode](https://support.google.com/tagmanager/answer/12962079?hl=en-IN)); opcje dla innych tagów opisuje [Tag Manager consent mode support](https://support.google.com/tagmanager/answer/10718549?hl=en). Według tej dokumentacji tag zablokowany brakiem zgody w momencie triggera nie odpala się później sam; dla Custom HTML w kontenerze niesprawdzone.

## Czego nie ma

- **Zmiennych GTM.** Konfiguracja (marki, OneLinki, wariant mapowania) siedzi w sekcji `KONFIGURACJA` na górze `gtm/attribution-link-rewriter.html`, a nie w kontenerze.
- **Triggera dla SPA.** Strona jest wielostronicowa, każda podstrona ładuje oba tagi od nowa.
