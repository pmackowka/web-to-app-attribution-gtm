# GitHub Actions: jak to działa i które akcje się przydadzą

Stan na 2026-12-15. Wersje akcji i etykiety maszyn sprawdzone w dokumentacji GitHuba i w repozytoriach akcji. Numery wersji się zmieniają, więc przed użyciem zajrzyj do zakładki Releases danej akcji.

## 1. Czym jest GitHub Actions

GitHub Actions to system automatyzacji wbudowany w GitHuba. Po zdarzeniu w repozytorium (push, pull request, harmonogram, ręczne uruchomienie) GitHub uruchamia na swojej maszynie kolejne kroki zapisane w pliku YAML. Najczęściej to testy (CI), ale tak samo można zbudować obraz Dockera, wdrożyć usługę albo odświeżyć dane.

Pięć pojęć, od największego do najmniejszego:

| Pojęcie | Co to jest | W naszym `ci.yml` |
|---|---|---|
| Event | Zdarzenie, które startuje workflow | `push` na `main` i `pull_request` |
| Workflow | Jeden plik YAML w `.github/workflows/` | `ci.yml` |
| Job | Grupa kroków wykonywana na jednej maszynie | `test` |
| Step | Pojedynczy krok: polecenie (`run:`) albo akcja (`uses:`) | `checkout`, `setup-node`, `npm test` |
| Action | Gotowy, wielokrotnego użytku krok napisany przez kogoś innego (albo przez Ciebie) | `actions/checkout`, `actions/setup-node` |

## 2. Co dzieje się pod spodem

```
event (push)
  → GitHub czyta workflow z .github/workflows/
    → dla każdego job: rezerwuje świeżą maszynę wirtualną (runner)
      → kroki po kolei: pobranie kodu → instalacja narzędzi → polecenia
        → kod wyjścia ≠ 0 w którymkolwiek kroku = job czerwony
      → maszyna jest usuwana
```

- **Runner to zwykła maszyna wirtualna** (np. Ubuntu), na której działa program nasłuchujący zadań od GitHuba. Każdy job dostaje świeżą, pustą maszynę ([docs](https://docs.github.com/en/actions/get-started/understand-github-actions)), dlatego pierwszym krokiem jest prawie zawsze `actions/checkout`: bez niego na maszynie nie ma Twojego kodu.
- **Kroki jednego joba dzielą maszynę**, więc plik zapisany w kroku 2 jest widoczny w kroku 3. **Joby nie dzielą nic**: żeby przekazać plik z jednego joba do drugiego, używasz artefaktów (`upload-artifact` i `download-artifact`), a dla zależności cache (`actions/cache`).
- **Joby działają równolegle**, chyba że ustawisz kolejność przez `needs:`. Domyślny `timeout-minutes` jednego joba to 360 minut, a macierz (`strategy.matrix`) może wygenerować do 256 jobów na przebieg ([docs](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax)).
- **Dostęp do repozytorium** daje tymczasowy token `GITHUB_TOKEN`. Sekcja `permissions:` w workflow zawęża jego uprawnienia, u nas do `contents: read`.

## 3. Wybór maszyny (`runs-on:`)

Maszynę wybierasz jedną linijką w jobie, np. `runs-on: ubuntu-24.04`. Standardowe maszyny GitHuba ([docs: repozytoria publiczne](https://docs.github.com/en/actions/how-tos/write-workflows/choose-where-workflows-run/choose-the-runner-for-a-job), [docs: prywatne](https://docs.github.com/en/actions/reference/runners/github-hosted-runners)). Parametry zależą od typu repozytorium, a dysk to zawsze 14 GB:

| System | CPU / RAM, repo publiczne | CPU / RAM, repo prywatne | Etykiety |
|---|---|---|---|
| Linux x64 (lekki) | 1 / 5 GB, limit 15 min na job | 1 / 5 GB, limit 15 min na job | `ubuntu-slim` |
| Linux x64 | 4 / 16 GB | 2 / 8 GB | `ubuntu-latest`, `ubuntu-24.04`, `ubuntu-22.04`, `ubuntu-26.04` |
| Linux arm64 | 4 / 16 GB | 2 / 8 GB | `ubuntu-24.04-arm`, `ubuntu-22.04-arm`, `ubuntu-26.04-arm` |
| Windows x64 | 4 / 16 GB | 2 / 8 GB | `windows-latest`, `windows-2025`, `windows-2022` |
| macOS arm64 (M1) | 3 / 7 GB | 3 / 7 GB | `macos-latest`, `macos-15`, `macos-26` |
| macOS Intel | 4 / 14 GB | 4 / 14 GB | `macos-15-intel`, `macos-26-intel` |

Poza standardowymi są jeszcze dwie opcje:

- **Larger runners:** płatne maszyny o większej konfiguracji ([docs](https://docs.github.com/en/actions/how-tos/manage-runners/larger-runners)).
- **Self-hosted:** własna maszyna z zainstalowanym programem runnera, wybierana etykietami, np. `runs-on: [self-hosted, linux, x64, gpu]`. Przydaje się, gdy potrzebny jest dostęp do sieci wewnętrznej, GPU albo nietypowy system.

Rzeczy do zapamiętania:

- **Koszt zależy od typu repozytorium, nie od systemu:** standardowe maszyny Ubuntu, Windows i macOS są darmowe i bez limitu w repozytoriach publicznych, a w prywatnych zużywają minuty z planu, potem są rozliczane za minutę ([docs](https://docs.github.com/en/actions/concepts/billing-and-usage)). Dokumentacja wspomina o mnożnikach minut dla systemów, ich wartości nie sprawdzałem. Larger runners są płatne zawsze, self-hosted nie ma opłat GitHuba. Ten projekt jest publiczny.
- **Przypinaj system:** `ubuntu-latest` wskazuje na różną wersję zależnie od źródła (dokumentacja GitHuba mówi o 24.04, README repozytorium `runner-images` o 26.04). Dlatego w `ci.yml` jest `ubuntu-24.04`, a nie `latest`: wynik testów nie zmienia się sam w dniu, gdy GitHub zmieni alias.
- **Lekka maszyna:** `ubuntu-slim` ma 1 CPU i limit 15 minut na job, więc wystarcza na proste testy, a nie na budowanie obrazów.

## 4. Czym jest akcja i skąd ją brać

Akcja to repozytorium z plikiem `action.yml` w korzeniu, który opisuje wejścia (`with:`), wyjścia i sposób uruchomienia. Są trzy rodzaje ([docs](https://docs.github.com/en/actions/concepts/workflows-and-actions/custom-actions)):

1. **JavaScript:** działa bezpośrednio na maszynie (`checkout`, `setup-node`).
2. **Docker container:** działa w kontenerze z własnym środowiskiem.
3. **Composite:** pakiet kilku kroków `run:` i `uses:` pod jedną nazwą.

Zapis `uses: właściciel/repozytorium@wersja`:

- `actions/...` to akcje GitHuba (około 30 realnych). Reszta to akcje innych firm i osób, np. `google-github-actions/...` czy `astral-sh/...`.
- **Wersja po `@`** to tag wersji (`@v7`), gałąź (`@main`) albo pełny SHA commita. Tag można przesunąć, SHA nie. Dla akcji spoza GitHuba, które dostają Twój kod i sekrety, przypinaj SHA albo przynajmniej tag i czytaj kod akcji.
- **Własna akcja** w tym samym repozytorium: `uses: ./.github/actions/nazwa`.

## 5. Top 15 akcji do analityki i inżynierii danych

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
- Akcje 1, 2, 5–8 i 14 są od GitHuba. Pozostałe pochodzą od innych firm (Astral, Google, Docker, HashiCorp, `dorny`), więc stosuj zasadę z punktu 4 o przypinaniu wersji.

## 6. Minimalny wzór dla projektu danych

```yaml
name: CI
on:
  pull_request:
permissions:
  contents: read
jobs:
  test:
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/checkout@v7
      - uses: astral-sh/setup-uv@v10
        with:
          enable-cache: true
      - run: uv run --frozen pytest
```

To szkielet, nie część repozytorium: ten projekt używa `setup-node` i `npm test`.
