# GitHub Actions: jak to działa i które akcje się przydadzą

Stan na 2026-12-16. Wersje akcji sprawdzone w dokumentacji GitHuba i w repozytoriach akcji. Numery wersji się zmieniają, więc przed użyciem zajrzyj do zakładki Releases danej akcji.

## 1. Czym jest GitHub Actions

GitHub Actions to system automatyzacji wbudowany w GitHuba. Po zdarzeniu w repozytorium (push, pull request, harmonogram, ręczne uruchomienie) GitHub uruchamia na swojej maszynie kolejne kroki zapisane w pliku YAML. Najczęściej to testy (CI), ale tak samo można zbudować obraz Dockera, wdrożyć usługę albo odświeżyć dane.

Pojęcia, od największego do najmniejszego. ★ oznacza to, czego używa nasz `ci.yml`.

| Pojęcie | Co to jest | Możliwe wartości lub przykład |
|---|---|---|
| Event | Zdarzenie, które startuje workflow | `push` ★: ktoś wypchnął commity (u nas na `main`).<br>`pull_request` ★: ktoś otworzył albo zaktualizował pull request.<br>`schedule`: harmonogram w składni cron, domyślnie w UTC, najczęściej co 5 minut.<br>`workflow_dispatch`: ręczne uruchomienie z GitHuba, API albo `gh`.<br>`workflow_call`: ten workflow wywołuje inny workflow.<br>`release`: ktoś opublikował albo zmienił release.<br>`issues`: ktoś otworzył, edytował albo zamknął issue. |
| Workflow | Jeden plik YAML z całym procesem | `.github/workflows/ci.yml` ★ |
| Job | Grupa kroków na jednej, własnej maszynie | `test` ★ |
| Step | Pojedynczy krok joba, jest albo `run:`, albo `uses:` | trzy kroki w jobie `test` ★ |
| `run:` | Krok, w którym sam piszesz polecenie do terminala | `run: npm test` ★ |
| `uses:` | Krok, w którym wywołujesz akcję, czyli gotowy kod napisany wcześniej | `uses: actions/checkout@v5` ★ |

Uniwersalny szkielet, co w czym siedzi:

```yaml
name: <nazwa workflow>

on:                        # EVENT: kiedy uruchomić
  <event>:

permissions:               # co wolno zrobić w repozytorium
  contents: read

jobs:                      # JOBY: jeden albo wiele
  <job_1>:
    runs-on: <system>      # maszyna tylko dla tego joba
    steps:                 # KROKI: wykonywane po kolei
      - uses: <właściciel>/<akcja>@<wersja>   # gotowa akcja
        with:
          <parametr>: <wartość>               # ustawienia akcji
      - run: <polecenie>                      # własna komenda

  <job_2>:
    needs: <job_1>         # poczekaj, aż job_1 się uda
    runs-on: <system>      # druga, niezależna maszyna
    steps:
      - run: <polecenie>
```

## 2. Co dzieje się pod spodem

Każdy job dostaje własną, świeżą maszynę. Joby nie widzą nawzajem swoich plików, więc plik przekazuje się jako artefakt.

```
event (push)
  └─ workflow
       │
       ├─ job: build                          ◀ maszyna A (świeży Ubuntu)
       │    1. uses: actions/checkout
       │    2. run: <polecenie>                  powstaje plik raport.csv
       │    3. uses: actions/upload-artifact ──┐
       │    koniec: maszyna A jest usuwana     │
       │                                       ▼
       │                              artefakt „raport”
       │                              (przechowuje go GitHub)
       │                                       │
       └─ job: deploy  (needs: build)          │  ◀ maszyna B (drugi świeży Ubuntu)
            1. uses: actions/download-artifact ◀┘  dopiero teraz jest tu raport.csv
            2. run: <polecenie na raport.csv>
            koniec: maszyna B jest usuwana
```

Strategie uruchamiania jobów ([docs](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax)):

| Strategia | Zapis | Przebieg | Kiedy |
|---|---|---|---|
| Domyślna | nic nie piszesz | `lint` i `test` startują równolegle | joby od siebie nie zależą |
| Kolejność | `needs: build` | `build` → `deploy`; gdy `build` padnie, `deploy` jest pomijany | drugi job potrzebuje wyniku pierwszego |
| Macierz | `strategy.matrix` | jeden job powiela się na warianty (Node 22, Node 24), każdy na własnej maszynie, równolegle; `max-parallel` ogranicza liczbę naraz | to samo trzeba sprawdzić w kilku wersjach albo systemach |

## 3. Czym jest akcja

Akcja to gotowy krok z cudzego albo Twojego repozytorium, wywoływany przez `uses: właściciel/repozytorium@wersja`.

- `actions/...` są od GitHuba, reszta od innych firm i osób.
- Cudzym akcjom przypinaj wersję (`@v7` albo pełny SHA commita), bo dostają Twój kod i sekrety.

## 4. Top 15 akcji do analityki i inżynierii danych

Dobór pod Twój stack: Python, GCP (BigQuery, Cloud Run dla server-side GTM), dbt i Airflow, tracking w JS. Dla dbt, Airflow i BigQuery nie ma oficjalnych akcji. Instalujesz je przez `pip`/`uv` i uruchamiasz w kroku `run:` (np. `dbt build`).

| # | Akcja | Wersja | Do czego | Kiedy w Twojej pracy |
|---|---|---|---|---|
| 1 | `actions/checkout` | v7 | Pobiera kod repozytorium na maszynę | Pierwszy krok prawie każdego workflow |
| 2 | `actions/setup-python` | v7 | Instaluje wybraną wersję Pythona, opcjonalnie cache dla pip/pipenv/poetry | Testy DAG-ów Airflow, skryptów, bibliotek |
| 3 | `astral-sh/setup-uv` | v10 | Instaluje `uv` z cache, uruchamia `uv run pytest` | Szybsza alternatywa dla pip przy zależnościach dbt/Airflow |
| 4 | `astral-sh/ruff-action` | v4 | Uruchamia linter i formatter Ruff | Kontrola jakości kodu Pythona w pull requestach |
| 5 | `actions/setup-node` | v7 | Instaluje Node.js | Testy tagów GTM i innego kodu JS (jak w tym projekcie) |
| 6 | `actions/cache` | v6 | Zapisuje i przywraca katalogi między przebiegami | Paczki dbt (`dbt_packages`), cache zależności |
| 7 | `actions/upload-artifact` | v7 | Zapisuje pliki z joba jako artefakt przebiegu | Raporty testów, `manifest.json` z dbt, wyniki symulacji |
| 8 | `actions/download-artifact` | v8 | Pobiera artefakt w innym jobie | Przekazanie wyniku z joba „build” do joba „deploy” |
| 9 | `google-github-actions/auth` | v3 | Loguje do Google Cloud, preferowane przez Workload Identity Federation | Dostęp do BigQuery i Cloud Run bez trzymania klucza JSON w sekretach |
| 10 | `google-github-actions/setup-gcloud` | v3 | Instaluje `gcloud` | Polecenia `gcloud` i `bq` w kroku `run:` |
| 11 | `google-github-actions/deploy-cloudrun` | v3 | Wdraża usługę na Cloud Run (z obrazu albo ze źródeł) | Wdrożenie kontenera server-side GTM albo mikrousługi danych |
| 12 | `docker/build-push-action` | v7 | Buduje obraz Dockera i wypycha go do rejestru | Obrazy dla Cloud Run, Composera, własnych zadań |
| 13 | `dorny/paths-filter` | v4 | Wykrywa, które pliki się zmieniły, i warunkuje joby | Uruchamianie `dbt build` tylko, gdy zmieniły się modele |
| 14 | `actions/github-script` | v9 | Skrypt JS wywołujący API GitHuba w kroku | Komentarz z wynikiem testów danych pod pull requestem |
| 15 | `hashicorp/setup-terraform` | v4 | Instaluje Terraform CLI | Infrastruktura GCP jako kod (datasety, konta serwisowe) |

Uwagi do tabeli:

- `google-github-actions/auth` wymaga w jobie uprawnienia `id-token: write`, a README akcji zaleca Workload Identity Federation zamiast klucza konta serwisowego ([README](https://github.com/google-github-actions/auth)).
- `deploy-cloudrun` nie jest oficjalnie wspieranym produktem Google (informacja z README akcji).
- `docker/build-push-action` zwykle idzie w parze z `docker/login-action` i `docker/setup-buildx-action`.
- `pre-commit/action` pominąłem: jej README mówi, że działa w trybie „maintenance-only”. Zamiast niej Ruff (nr 4) albo `pre-commit.ci`.
- Akcje 1, 2, 5–8 i 14 są od GitHuba. Pozostałe pochodzą od innych firm (Astral, Google, Docker, HashiCorp, `dorny`), więc stosuj zasadę z punktu 3 o przypinaniu wersji.

## 5. Maszyny i koszt w skrócie

- **Wybór systemu:** w jobie ustawiasz `runs-on:` na jeden z trzech systemów GitHuba: Ubuntu, Windows albo macOS (np. `ubuntu-24.04`). W analityce i inżynierii danych wystarcza Ubuntu.
- **Koszt zależy od typu repozytorium:** w repozytorium publicznym standardowe maszyny wszystkich trzech systemów są darmowe, a w prywatnym zużywają minuty z planu i potem są płatne ([docs](https://docs.github.com/en/actions/concepts/billing-and-usage)). Ten projekt jest publiczny.
