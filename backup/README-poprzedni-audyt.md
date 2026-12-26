# SlowPrint — audyt i przygotowanie kopii zapasowej, 26.12.2026

Ta paczka nie jest aktualizacją strony ani repozytorium. Nie kopiuj jej do katalogu publicznego Cloudflare ani GitHub. Nie nadpisuje commitu 6f1919c.

## Zmiany już wdrożone w Supabase

- Odebrano EXECUTE na public.rls_auto_enable() (PUBLIC, anon, authenticated). Wyzwalacz ensure_rls pozostaje aktywny; test utworzenia tabeli w wycofywanej transakcji potwierdził RLS.
- Politykę SELECT orders_select_own zoptymalizowano przez (select auth.uid()).
- Dodano indeks orders_user_created_at_idx (user_id, created_at DESC).
- Dodano kontrolę kwoty nieujemnej i skończonej oraz niepustej tablicy items. Klient może INSERT tylko kolumny używane przez formularz, bez id i created_at.
- Ponowny test RLS i ograniczeń w transakcji wycofanej. Zachowano wszystkie 2 zamówienia i 3 konta. Nie wysłano maili.

slowprint-backup-config.json to prawdziwy odczyt metadanych public.orders i rls_auto_enable po zmianach. To kopia konfiguracji, bez rekordów klientów, haseł i tokenów; nie zastępuje kopii danych.

## Kopie danych poza Supabase

Darmowy plan wymaga własnego eksportu. Skrypt tworzy logiczną kopię schematów public i auth (w tym wrażliwe dane logowania); szyfruje strumień GPG w trakcie odczytu. Nie zapisuje jawnego pliku SQL ani hasła do polecenia lub pliku. Zapisuje sumę SHA256. Zachowuj kopie poza repozytorium, w prywatnym katalogu. Kopia nie obejmuje obiektów Storage, konfiguracji platformy, sekretów, projektów Edge Functions, DNS ani Web3Forms. Nie jest pełną kopią infrastruktury.

### Pierwsza kopia na Windows
1. Zapewnij klienty PostgreSQL 17+ (pg_dump, pg_restore w PATH), Python 3.12+ i GnuPG/Gpg4win. Oficjalne źródła: https://www.postgresql.org/download/windows/ i https://www.gpg4win.org/. Sprawdź `pg_dump --version` i `gpg --version`.
2. W GPG utwórz klucz szyfrujący, zabezpiecz prywatny klucz mocną frazą i wykonaj jego oddzielną kopię. Sprawdź jego pełny odcisk palca (`gpg --list-keys --with-fingerprint`). Nie udostępniaj klucza prywatnego.
3. Supabase → projekt → Connect. Pobierz host Direct connection lub Session pooler (port 5432), użytkownika i certyfikat CA zgodnie z ustawieniami SSL projektu. Nie wklejaj URI zawierającego hasło do czatu.
4. W PowerShell przejdź do katalogu tej paczki. Zastąp wartości oznaczone nawiasami i dopasuj katalog poza repozytorium:

```powershell
py backup_slowprint.py --host "HOST_Z_CONNECT" --db-user "UZYTKOWNIK_Z_CONNECT" --ca "C:\Kopie\supabase-ca.crt" --recipient "PELNY_ODCISK_KLUCZA_GPG" --out "C:\Kopie\SlowPrint"
```

Skrypt zapyta o hasło bazy lokalnie, bez echa. Używa verify-full i certyfikatu CA. Jeśli pojawi się błąd SSL, sprawdź właściwy certyfikat i host. Nie wyłączaj weryfikacji TLS.

5. Uruchom weryfikację pliku (zastąp nazwę rzeczywistą ścieżką):

```powershell
py backup_slowprint.py --verify "C:\Kopie\SlowPrint\slowprint-db-DATA.dump.gpg"
```

To sprawdza deszyfrowanie i odczyt katalogu archiwum, a nie odtworzenie w działającej bazie. Przed poleganiem na kopiach przeprowadź test odtworzenia w odseparowanym środowisku testowym (uwaga na zarządzany schemat auth, uprawnienia, role i identyfikatory). Nie uruchamiaj restore na produkcji. Potwierdź dostępność i zgodność danych po takim teście.

### Harmonogram i retencja
Zalecane codziennie, co najmniej jedna kopia poza komputerem w zaszyfrowanej formie, 30 dni retencji. Ta wersja skryptu wymaga interaktywnego podania hasła; harmonogram bez nadzoru wymaga osobnego bezpiecznego mechanizmu przechowywania poświadczeń i testu odtwarzania. Celowo nie skonfigurowano automatycznego kasowania żadnych kopii. Nie wysyłaj plików do publicznego repository.

Test skryptu wykonano na sztucznej próbce z atrapami pg_dump/pg_restore i GPG (przepływ, błąd, czyszczenie częściowego pliku, zachowanie starej kopii). Uruchomienie realnego GPG w środowisku audytu nie powiodło się, ponieważ gpg-agent nie mógł utworzyć gniazda. Rzeczywisty backup produkcyjnych danych i pełny test odtworzenia pozostają do wykonania lokalnie. Brak danych logowania do bezpośredniego połączenia i publicznego klucza szyfrowania użytkownika.

## Dalsza ochrona
- CAPTCHA: darmowa opcja hCaptcha Web3Forms wymaga dopasowania obu formularzy AJAX, przesyłania tokenu oraz obowiązkowego sprawdzenia po stronie Web3Forms. Wdrożenie skoordynować z nowym buildem. Whitelist domen i Turnstile w Web3Forms wymagają planu Pro.
- Docelowo przenieść obsługę zgłoszeń do Cloudflare Worker: walidacja tokenu, limity, kontrola danych, zapisy i mail z jednego punktu. Zablokować bezpośrednią możliwość wstawiania przez anon/authenticated dopiero po przełączeniu wszystkich klientów; nie wyłączać działającego formularza wcześniej. Ceny obliczane przez przeglądarkę traktować jako szacunek do weryfikacji.
- WWW: sprawdzić w panelu Cloudflare domenę www i ewentualne przekierowanie na https://slowprint.pl/; kontrola z audytu zwracała 503 z proxy, nie ustalono przyczyny DNS ani reguł.
- Nie wykonywać testów mailowych i rzeczywistych zamówień bez ustalenia testowego scenariusza.

Dokumentacja: https://supabase.com/docs/guides/platform/backups
https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore
https://docs.web3forms.com/getting-started/customizations/spam-protection/hcaptcha
