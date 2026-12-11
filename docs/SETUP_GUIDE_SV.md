# Steg-för-steg: från kod till lansering

Den här guiden tar dig från koden i det här projektet till en app i App Store och Google Play. Följ stegen i ordning. Varje del slutar med en kontrollpunkt, så att du vet att allt fungerar innan du går vidare.

Den tekniska dokumentationen på engelska ligger i `supabase/README.md`, `admin/README.md` och `docs/LAUNCH_CHECKLIST.md`. Den här guiden bygger på dem.

> **Tre regler som gäller hela vägen**
> 1. **Hemliga nycklar** ska aldrig in i appen, i koden eller i Git. Det gäller Supabase `service_role`/`sb_secret_…`, Stripe `sk_…`, alla `*_SECRET` och lösenord. De hör bara hemma i Supabase "Secrets" och i en lösenordshanterare.
> 2. **`seed.sql`** körs aldrig i den riktiga databasen, eftersom den skapar demokonton med kända lösenord.
> 3. **Spara alla lösenord och nycklar** i en lösenordshanterare, till exempel 1Password eller Bitwarden, i samma stund som du skapar dem.

---

## Del 0 – Innan du börjar

**Det här behöver du:**
- En dator med Mac eller Windows. Mac behövs inte, eftersom iPhone-appen byggs i molnet av Expo.
- En iPhone och en Android-telefon att testa på. Låna en Android om du inte har någon.
- Ett företag med organisationsnummer. Butikerna och villkoren kräver det.
- En egen domän, till exempel `cutline.se`, för e-post och webbsidor. Den kostar cirka 100–200 kr per år.

**Installera de här programmen på datorn:**
1. **Node.js 22 (LTS)** från nodejs.org.
2. **Git** från git-scm.com. På Mac finns det redan om du har Xcode-verktygen.
3. **EAS-verktyget** för att bygga appen. Öppna Terminalen (Mac) eller PowerShell (Windows) och skriv:
   ```bash
   npm install -g eas-cli
   ```
4. **Supabase-verktyget** behöver du inte installera. Du kör det med `npx supabase …` i stegen nedan.

**Packa upp projektet:** packa upp `cutline-barber-marketplace.zip` i en mapp, till exempel `Dokument/cutline`. Alla kommandon i guiden körs från den mappen om inget annat står.

**Ungefärliga kostnader:**

| Tjänst | Kostnad |
| --- | --- |
| Apple Developer | cirka 1 100 kr per år |
| Google Play | cirka 270 kr en gång |
| Supabase Pro | cirka 270 kr per månad (rekommenderas vid lansering, se Del 3) |
| Vercel Pro | cirka 220 kr per månad (gratisnivån får inte användas kommersiellt) |
| Resend (e-post) | gratis upp till 3 000 mejl per månad |
| Expo | gratis att börja med |

---

## Del 1 – Skapa kontona (börja i dag, vissa tar flera dagar)

Gör den här delen först, eftersom Apple och Google kan ta allt från några dagar till ett par veckor på sig.

1. **D-U-N-S-nummer för ditt företag.** Apple och Google kräver det för företagskonton. Det är gratis.
   - Sök på ditt företag via Apples D-U-N-S-sökning, som du hittar när du börjar registreringen hos Apple.
   - Finns inget nummer, beställ ett gratis. Det kan ta upp till ett par veckor.
2. **Apple Developer Program** på developer.apple.com/programs.
   - Registrera dig som *Organization*, inte som privatperson, så står företagsnamnet i App Store.
   - Du behöver D-U-N-S-numret och ett Apple-ID med tvåstegsverifiering.
3. **Google Play Console** på play.google.com/console.
   - Välj *Organisation* och ange D-U-N-S-numret.
   - Privatkonton måste enligt Googles regler först testa appen med minst 12 testare i 14 dagar innan de får publicera. Företagskonton slipper det kravet.
4. **Expo** på expo.dev. Skapa ett konto, gärna en *organization* med företagets namn.
5. **Supabase** på supabase.com, logga in med ditt konto.
6. **GitHub** på github.com, för koden och de automatiska testerna.
7. **Vercel** på vercel.com, för adminpanelen. Logga in med GitHub.
8. **Resend** på resend.com, för e-posten till användarna.
9. **Domän.** Köp den hos till exempel Loopia eller One.com om du inte redan har en.

**Kontrollpunkt:** du kan logga in på Expo, Supabase, GitHub, Vercel och Resend. Apple och Google är ansökta och kan vara klara senare.

---

## Del 2 – Lägg koden på GitHub

1. Skapa ett **privat** repository på GitHub, till exempel `cutline`.
2. Öppna terminalen i projektmappen och kör:
   ```bash
   git init -b main
   git add -A
   git commit -m "Cutline"
   git remote add origin https://github.com/<ditt-konto>/cutline.git
   git push -u origin main
   ```
3. Öppna repot på GitHub och klicka på fliken **Actions**. Testerna startar automatiskt och ska bli gröna efter några minuter.
4. Skydda huvudgrenen: **Settings → Branches → Add rule** för `main`. Kryssa i *Require status checks to pass* och välj testerna.

**Kontrollpunkt:** alla jobb under Actions är gröna.

---

## Del 3 – Databasen (Supabase)

### 3.1 Skapa projektet
1. **New project** i Supabase.
   - Namn: `cutline`.
   - Region: **Stockholm (eu-north-1)**, eller Frankfurt om Stockholm saknas.
   - Lösenord för databasen: låt Supabase skapa ett starkt och spara det i lösenordshanteraren.
2. Uppgradera till **Pro** innan lansering. Gratisnivån pausar projektet efter en veckas inaktivitet och har ingen backup.

### 3.2 Lägg in databasstrukturen
Kör i terminalen från projektmappen:
```bash
npx supabase login                       # öppnar webbläsaren
npx supabase init                        # om den frågar om VS Code/Deno: svara N
npx supabase link --project-ref <ref>    # <ref> är koden i projektets adress, till exempel abcdxyz
npx supabase db push                     # lägger in alla migreringar
```
`db push` listar 16 migreringar och frågar om den ska fortsätta. Svara **Y**.

Om `supabase init` säger att `config.toml` redan finns, hoppa över det steget.

### 3.3 Inloggning och e-post
Allt detta görs i Supabase-panelen under **Authentication**.

1. **Sign In / Providers → Email:**
   - På: *Enable email provider* och **Confirm email**.
   - Minsta lösenordslängd: **8**.
   - *Leaked password protection*: på. Det kräver Pro.
2. **URL Configuration:**
   - *Site URL*: din webbplats, till exempel `https://cutline.se`.
   - *Redirect URLs*: lägg till `cutline://**`.
3. **Multi-Factor:** se till att **TOTP** är på. Det krävs för att administratörer ska kunna logga in.
4. **E-post via Resend:**
   1. Lägg till din domän i Resend under **Domains**.
   2. Lägg in DNS-posterna som Resend visar hos din domänleverantör. Vänta tills domänen visas som *Verified*.
   3. Skapa en API-nyckel i Resend.
   4. Fyll i Supabase under **Project Settings → Authentication → SMTP Settings**:
      - Host `smtp.resend.com`
      - Port `465`
      - Användarnamn `resend`
      - Lösenord: API-nyckeln
      - Avsändare `noreply@dindomän.se`
      - Avsändarnamn `Cutline`
5. **Email Templates.** Appen använder sexsiffriga koder, inte länkar. Ersätt mallarna med de här:

   **Confirm signup**
   - Ämne: `Din kod till Cutline`
   - Innehåll:
     ```html
     <h2>Välkommen till Cutline</h2>
     <p>Skriv in den här koden i appen för att bekräfta din e-post:</p>
     <p style="font-size:28px;font-weight:bold;letter-spacing:4px">{{ .Token }}</p>
     <p>Koden gäller i en timme. Har du inte skapat ett konto kan du bortse från mejlet.</p>
     ```

   **Reset password**
   - Ämne: `Återställ ditt lösenord`
   - Innehåll:
     ```html
     <h2>Nytt lösenord</h2>
     <p>Skriv in den här koden i appen för att välja ett nytt lösenord:</p>
     <p style="font-size:28px;font-weight:bold;letter-spacing:4px">{{ .Token }}</p>
     <p>Koden gäller i en timme. Har du inte bett om ett nytt lösenord kan du bortse från mejlet.</p>
     ```

### 3.4 Serverfunktioner
Kör i terminalen. Varje `openssl`-rad skapar en slumpad hemlighet. Spara den, eftersom du behöver den igen strax.
```bash
npx supabase functions deploy delete-account

openssl rand -hex 32          # kopiera resultatet: PUSH-HEMLIGHETEN
npx supabase secrets set PUSH_WEBHOOK_SECRET=<PUSH-HEMLIGHETEN>
npx supabase functions deploy send-push --no-verify-jwt

openssl rand -hex 32          # kopiera resultatet: STÄDHEMLIGHETEN
npx supabase secrets set CLEANUP_CRON_SECRET=<STÄDHEMLIGHETEN>
npx supabase functions deploy storage-cleanup --no-verify-jwt

openssl rand -hex 32          # kopiera resultatet: E-POSTHEMLIGHETEN
npx supabase secrets set EMAIL_WEBHOOK_SECRET=<E-POSTHEMLIGHETEN>
npx supabase secrets set RESEND_API_KEY=<API-nyckeln från Resend> SITE_URL=https://dindomän.se
npx supabase secrets set EMAIL_FROM="Cutline <notiser@dindomän.se>"
npx supabase functions deploy send-email --no-verify-jwt
```
`send-email` skickar e-post om bokningar:
- nya förfrågningar till frisören
- bekräftelser, avbokningar och påminnelser till kunden
- besked när en frisörprofil godkänns.

Användarna kan stänga av e-posten under Profil. Du kan använda samma Resend-nyckel som för SMTP i 3.3.
På Windows utan `openssl` fungerar en lösenordshanterares generator lika bra. Använd 64 tecken, bara bokstäver och siffror.

Stripe- och BankID-funktionerna väntar till Del 9.

### 3.5 Push- och e-postnotiser från databasen
1. Gå till **Database → Webhooks → Create a new hook**:
   - Tabell `notifications`
   - Händelse **Insert**
   - Typ *Supabase Edge Functions*, funktion `send-push`, metod POST
   - Lägg till en HTTP-header: `x-webhook-secret` = PUSH-HEMLIGHETEN
2. Spara.
3. Skapa en **andra webhook** på samma sätt, men välj funktionen `send-email` och använd E-POSTHEMLIGHETEN i headern `x-webhook-secret`.

### 3.6 Schemalagda jobb
1. Gå till **Database → Extensions** och slå på **pg_cron** och **pg_net**.
2. Öppna **SQL Editor** och kör allt nedan i ett svep. Byt ut `<ref>` och `<STÄDHEMLIGHETEN>` först.

```sql
-- Påminnelser och förfrågningar som gått ut, var 15:e minut
select cron.schedule('cutline-jobs', '*/15 * * * *', 'select public.run_scheduled_jobs()');
-- Rensning av gammal data enligt integritetspolicyn, varje natt
select cron.schedule('cutline-retention', '41 2 * * *', 'select public.purge_expired_data()');
-- Städning av bilder som inte längre används, varje natt
select vault.create_secret('<STÄDHEMLIGHETEN>', 'cleanup_cron_secret');
select cron.schedule('cutline-storage-cleanup', '23 3 * * *', $$
  select net.http_post(
    url := 'https://<ref>.supabase.co/functions/v1/storage-cleanup',
    headers := jsonb_build_object('x-cron-secret',
      (select decrypted_secret from vault.decrypted_secrets where name = 'cleanup_cron_secret'))
  );
$$);
```

### 3.7 Backup och säkerhetskontroll
1. **Database → Backups:** kontrollera att det finns dagliga backuper. Pro har dem.
2. **Advisors → Security Advisor:** kör den. Den ska inte visa några varningar om RLS.

### 3.8 Ditt administratörskonto
1. Gå till **Authentication → Users → Add user → Create new user**. Ange din jobbmejl och ett starkt lösenord, och kryssa i *Auto Confirm User*.
2. Kör i SQL Editor:
   ```sql
   begin;
   select set_config('request.jwt.claims', '{"role":"service_role"}', true);
   update public.profiles set role = 'admin'
    where id = (select id from auth.users where email = 'du@dindomän.se');
   commit;
   ```

### 3.9 Spara adressen och nyckeln
Under **Project Settings → API** finns *Project URL* och *anon/publishable key*. De två är **publika** och används av appen och adminpanelen. Den hemliga *service_role*-nyckeln rör du inte.

**Kontrollpunkt:**
- **Table Editor** visar tabellerna, till exempel `barbers`, `bookings` och `reviews`, men inga demofrisörer.
- **Edge Functions** visar `delete-account`, `send-push`, `send-email` och `storage-cleanup`.
- SQL-frågan `select jobname from cron.job;` visar tre jobb.

---

## Del 4 – Adminpanelen (Vercel)

1. Klicka **Add New → Project** i Vercel och välj ditt GitHub-repo.
2. Sätt **Root Directory** till `admin`. Ramverket känns igen automatiskt som Next.js.
3. Lägg till två **Environment Variables**:
   - `NEXT_PUBLIC_SUPABASE_URL` = Project URL
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` = anon/publishable key

   Lägg aldrig in service_role-nyckeln här.
4. Klicka **Deploy**.
5. Lägg till en egen adress under **Settings → Domains**, till exempel `admin.dindomän.se`. Lägg in DNS-posten som Vercel visar.
6. Gå till adressen och logga in med administratörskontot från 3.8.
7. Skanna QR-koden med en autentiseringsapp, till exempel Google Authenticator eller 1Password, och skriv in koden.

**Kontrollpunkt:** du kommer in i adminpanelen och ser översikten.

---

## Del 5 – Villkor, integritetspolicy och support

1. Fyll i alla `[HAKPARENTESER]` i de tre dokumenten i `docs/legal/`.
2. Ta ställning till förslagen, till exempel åldersgräns och lagringstider.
3. Låt en jurist läsa dokumenten.
4. Publicera dem som tre webbsidor på din domän, till exempel:
   - `https://cutline.se/integritetspolicy`
   - `https://cutline.se/anvandarvillkor`
   - `https://cutline.se/frisorvillkor`
5. Skapa en supportadress, till exempel `support@dindomän.se`, och en sida eller adress för begäran om radering av konto. Google kräver det.
6. Teckna personuppgiftsbiträdesavtal (DPA) med Supabase, Expo, Resend och Vercel. Alla har färdiga avtal som du godkänner i deras inställningar eller på deras webbplats.

**Kontrollpunkt:** de tre sidorna öppnas i mobilens webbläsare.

---

## Del 6 – Bygg mobilappen

### 6.1 Appens identitet
Appens ID, `bundleIdentifier` och `package` i `mobile/app.json`, är i dag `com.cutline.app`. Byt till ett ID som bygger på din egen domän, till exempel `se.dittforetag.cutline`, både under `ios` och `android`. Det kan inte ändras efter publicering, och `com.cutline.app` kan redan vara upptaget.

### 6.2 Koppla till Expo
```bash
cd mobile
npm install
eas login
eas init                 # skapar projektet hos Expo och lägger in projectId i app.json
eas build:configure      # välj "All" – skapar eas.json
```

### 6.3 Inställningar för bygget
Gå till expo.dev → ditt projekt → **Environment variables**. Lägg till följande. Kryssa i både *preview* och *production*, och välj synligheten *Plain text*.

| Namn | Värde |
| --- | --- |
| `EXPO_PUBLIC_DATA_SOURCE` | `supabase` |
| `EXPO_PUBLIC_SUPABASE_URL` | Project URL |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | anon/publishable key |
| `EXPO_PUBLIC_SUPPORT_EMAIL` | `support@dindomän.se` |
| `EXPO_PUBLIC_PRIVACY_URL` | länken till integritetspolicyn |
| `EXPO_PUBLIC_TERMS_URL` | länken till användarvillkoren |
| `EXPO_PUBLIC_BARBER_TERMS_URL` | länken till frisörvillkoren |

Låt `EXPO_PUBLIC_PAYMENTS_ENABLED` och `EXPO_PUBLIC_BANKID_ENABLED` vara avstängda.

### 6.4 Pushnotiser för Android (Firebase)
1. Skapa ett projekt i Firebase på console.firebase.google.com.
2. Lägg till en **Android-app** med samma `package` som i 6.1. Ladda ner `google-services.json` och lägg den i mappen `mobile/`.
3. Lägg till följande i `mobile/app.json` under `android`:
   ```json
   "googleServicesFile": "./google-services.json"
   ```
4. Gå till Firebase → **Project settings → Service accounts → Generate new private key**. Det laddar ner en JSON-fil.
5. Ladda upp JSON-filen i Expo: kör `eas credentials`, välj Android → production → *Google Service Account* → *FCM V1*.

   Den här filen är **hemlig**. Lägg den aldrig i projektmappen eller i Git, och radera den från Hämtade filer när den är uppladdad.

iPhone-pushen sköts automatiskt. När du bygger för iOS första gången frågar EAS om du vill sätta upp push. Svara **ja**.

### 6.5 Första bygget
```bash
eas build --platform all --profile production
```
- Första gången loggar du in med ditt Apple-ID. Låt EAS skapa certifikat och nycklar åt dig.
- Bygget tar ungefär 15–30 minuter. Du följer det på expo.dev.

### 6.6 Testa på riktiga telefoner
- **iPhone:**
  1. Kör `eas submit --platform ios`.
  2. Bygget hamnar i App Store Connect → **TestFlight**.
  3. Lägg till dig själv som intern testare och installera appen via TestFlight.
- **Android:**
  1. Ladda upp `.aab`-filen från expo.dev **manuellt** första gången, i Play Console → **Testing → Internal testing**. Google kräver en manuell första uppladdning.
  2. Lägg till dig själv som testare och installera via länken.
  3. Senare uppladdningar kan göras med `eas submit --platform android`.

**Testa allt det här på båda telefonerna:**
- [ ] Skapa kundkonto. Koden kommer via e-post, från din domän och på svenska.
- [ ] Glömt lösenord: koden kommer och det nya lösenordet fungerar.
- [ ] Platsfrågan visas på svenska. Närmaste frisörer och avstånd stämmer.
- [ ] Skapa ett frisörkonto, lägg till tjänster och arbetstider, och ladda upp profil- och portfoliobilder. Kamera- och bildfrågorna ska vara på svenska.
- [ ] Godkänn frisören i adminpanelen. Frisören syns nu i sökningen.
- [ ] Boka som kund. Frisören får en **pushnotis** och ett **mejl** och accepterar. Kunden får en pushnotis och ett mejl.
- [ ] Avboka och boka igen. Markera besöket som genomfört. Recensera, svara på recensionen och anmäl en recension. Anmälan syns i adminpanelen.
- [ ] Länkarna till villkor och integritetspolicy öppnas, både i Profil och vid registrering.
- [ ] Hjälp och support öppnar ett mejl.
- [ ] Radera kontot. Kontot försvinner och frisörens kommande tid avbokas.

**Kontrollpunkt:** allt i listan fungerar på båda telefonerna.

---

## Del 7 – Butikerna

All text finns färdig i `docs/store/sv.md` och `docs/store/en.md`. Svaren till integritetsfrågorna finns i `docs/store/README.md`.

**Förbered:**
1. **Granskningskonton.** Skapa ett kundkonto och ett frisörkonto, och godkänn frisören i adminpanelen. Ge frisören några tjänster och arbetstider så att det går att boka. Uppgifterna skrivs bara in i butikernas formulär, aldrig i koden.
2. **Skärmbilder.** Ta 4–5 bilder från appen med riktiga frisörer:
   - startsidan
   - Utforska
   - en frisörprofil
   - val av tid
   - bekräftad bokning

   iPhone kräver storleken 6,9" (1320 × 2868). Google kräver minst två bilder.

**App Store (App Store Connect → My Apps → +):**
1. Skapa appen med ditt bundle ID och språket **svenska**.
2. Klistra in namn, underrubrik, beskrivning, sökord och reklamtext från `sv.md`. Lägg till engelska under *Localizations*.
3. Fyll i:
   - kategori **Livsstil**
   - åldersgräns enligt frågeformuläret, vilket bör bli 4+
   - länk till integritetspolicyn och supportsidan
4. **App Privacy:** svara enligt tabellen i `docs/store/README.md`.
5. **App Review Information:** skriv in granskningskontona och klistra in granskningsnoten från `docs/store/README.md`.
6. Välj bygget från TestFlight och klicka **Submit for Review**. Granskningen tar oftast 1–3 dagar.

**Google Play (Play Console → din app):**
1. Fyll i **Main store listing**:
   - namn, kort och lång beskrivning från `sv.md`
   - ikonen `docs/store/assets/icon-512.png`
   - omslagsbilden `docs/store/assets/feature-graphic.png`
   - skärmbilderna
2. Fyll i under **App content**:
   - integritetspolicyn
   - **Data safety** enligt `docs/store/README.md`
   - innehållsklassning
   - målgrupp 16+
   - ingen reklam
   - inloggningsuppgifter under *App access*
   - länk eller e-post för radering av konto
3. Fyll i kategori **Skönhet**, kontaktuppgifter och land **Sverige**.
4. Gå till **Production → Create new release**, välj bygget och klicka **Send for review**. Granskningen tar oftast några dagar.

---

## Del 8 – Sista kollen före lansering

- [ ] Testerna på GitHub är gröna.
- [ ] Inga hemligheter i koden. Kör i projektmappen:
  `git grep -nE "service_role|sb_secret_|sk_live|whsec_"`. Den ska bara hitta förklarande text, aldrig en riktig nyckel.
- [ ] Gratis bevakning är uppsatt, till exempel UptimeRobot, för adminpanelen och `https://<ref>.supabase.co/functions/v1/send-push`.
- [ ] Någon ansvarar för anmälningar och nya frisörer i adminpanelen, till exempel varje vardag morgon och kväll, och för supportmejlen.
- [ ] Testa att återställa en backup till ett separat testprojekt en gång, så att du vet hur det går till.
- [ ] Det finns frisörer i appen. Godkänn de första 10–20 innan du marknadsför den, så att kunderna inte möts av en tom karta.

---

## Del 9 – Efter lansering: kortbetalning och BankID

Båda är byggda men avstängda. Slå på dem en i taget när grunden fungerar.

- **Kortbetalning:**
  1. Skapa ett Stripe-konto med *Connect* (Express) och lägg in nycklarna som Supabase-secrets.
  2. Driftsätt Stripe-funktionerna och webhookarna.
  3. Testa med testkortet 4242 4242 4242 4242.
  4. Sätt `EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY` och `EXPO_PUBLIC_PAYMENTS_ENABLED=true` och bygg en ny version.

  Uppdatera frisörvillkoren med 30 dagars varsel innan provision tas ut. Exakta steg finns i `supabase/README.md` under "Stripe Connect".
- **BankID:**
  1. Teckna avtal med en leverantör, till exempel Criipto, och lägg in `BANKID_*`-hemligheterna.
  2. Driftsätt `bankid-start` och `bankid-callback`, och lägg till det timvisa städjobbet.
  3. Sätt `EXPO_PUBLIC_BANKID_ENABLED=true`.

  Se `supabase/README.md` under "BankID".

---

## Felsökning

| Problem | Lösning |
| --- | --- |
| Appen visar fortfarande demofrisörer | `EXPO_PUBLIC_DATA_SOURCE` är inte `supabase` i bygget. Kontrollera variablerna på expo.dev och bygg igen |
| Appen startar inte och säger att nyckeln är fel | Du har lagt in service_role-nyckeln. Använd anon/publishable-nyckeln |
| Ingen kod kommer via e-post | Kontrollera att domänen är *Verified* i Resend, SMTP-uppgifterna i Supabase och skräpposten. Mallen måste innehålla `{{ .Token }}` |
| Mejl om bokningar kommer inte | Kontrollera den andra webhooken (3.5), hemligheterna `RESEND_API_KEY`, `EMAIL_FROM` och `EMAIL_WEBHOOK_SECRET`, och att avsändardomänen är verifierad i Resend. Se också **Edge Functions → send-email → Logs** och att användaren inte stängt av e-postnotiser under Profil |
| Pushnotiser kommer inte | Pushnotiser fungerar bara på riktig telefon med ett bygge från EAS. Kontrollera webhooken från 3.5 och att headern är exakt `x-webhook-secret`. På Android: kontrollera Firebase-stegen i 6.4. Under **Edge Functions → send-push → Logs** ser du fel |
| Påminnelser skickas inte | Kör `select * from cron.job_run_details order by start_time desc limit 10;` i SQL Editor för att se om jobben körs |
| Adminpanelen släpper inte in dig | Kontot måste ha rollen `admin` (3.8) och du måste ha gått igenom tvåstegsverifieringen. Tappad autentiseringsapp: Authentication → Users → ta bort kontots faktor och logga in igen |
| En ny frisör syns inte i sökningen | Nya frisörer måste godkännas i adminpanelen först |

Kör du fast kan du klistra in felmeddelandet hit, så hjälper jag dig vidare.
