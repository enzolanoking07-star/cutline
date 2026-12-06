# Lansera Cutline som webbsida först

Du kan testa idén som en vanlig hemsida, till exempel `https://cutline.se`, som folk hittar via Google och öppnar i Safari eller Chrome. Det är samma app som blir iPhone- och Android-appen senare. Ingenting behöver byggas om, och allt som sparas, som konton, frisörer, bokningar och recensioner, följer med när apparna kommer.

Du behöver **inte** Apple, Google Play, Expo-byggen eller Firebase för det här. Del 1, 6 och 7 i [SETUP_GUIDE_SV.md](SETUP_GUIDE_SV.md) hoppar du över tills vidare.

## Vad webbsidan klarar och inte klarar

**Fungerar som i appen:**
- Sökning och karta.
- Avstånd. Webbläsaren frågar om platsen.
- Frisörprofiler, bokning, avbokning och recensioner.
- Inloggning med kod via e-post.
- Uppladdning av bilder.
- Notiser i sidan och **e-postnotiser**.
- Chatt mellan kund och frisör. Kunden skickar en förfrågan, och frisören väljer om hen vill godkänna den.
- Radering av konto.
- Frisörernas verktyg.

**Det här skiljer sig:**
- **E-post i stället för push.** Pushnotiser finns bara i apparna. På webben får frisören ett **mejl** vid varje ny bokningsförfrågan, och kunden får mejl när tiden bekräftas, avbokas eller närmar sig. Klockan i sidan visar olästa notiser.
- **"Lägg till på hemskärmen".** Besökare kan spara sidan på hemskärmen i Safari: Dela → Lägg till på hemskärmen. Då ser den ut som en app med Cutline-ikonen.
- **På datorskärm** visas sidan som en centrerad mobilvy.

## Det här behöver du

- **Supabase:** databasen, cirka 270 kr per månad för Pro, se Del 3 i huvudguiden.
- **Vercel:** webbhotell. Pro krävs för kommersiell användning, cirka 220 kr per månad.
- **Resend:** e-post, gratis upp till 3 000 mejl per månad.
- **GitHub:** gratis.
- **En egen domän**, cirka 100–200 kr per år.

## Steg 1 – Koden på GitHub

Följ **Del 2** i [SETUP_GUIDE_SV.md](SETUP_GUIDE_SV.md).

## Steg 2 – Databasen

Följ **hela Del 3** i [SETUP_GUIDE_SV.md](SETUP_GUIDE_SV.md), men med en skillnad. Under 3.3 → **URL Configuration** sätter du *Site URL* till webbsidans adress, till exempel `https://cutline.se`.

Gör `send-email` och dess webhook, 3.4 och 3.5. Det är de som skickar e-postnotiserna. Delarna om `send-push` kan du hoppa över tills vidare, men det skadar inte att göra dem.

## Steg 3 – Adminpanelen

Följ **Del 4** i [SETUP_GUIDE_SV.md](SETUP_GUIDE_SV.md). Där godkänner du nya frisörer och hanterar anmälningar.

## Steg 4 – Publicera webbsidan på Vercel

1. Klicka **Add New → Project** i Vercel och välj samma GitHub-repo igen. Det blir ett eget projekt bredvid adminpanelen.
2. Sätt **Root Directory** till `mobile`. Byggkommandot och mappen läses automatiskt från `mobile/vercel.json`, så där behöver du inte ändra något.
3. Lägg till **Environment Variables**:

   | Namn | Värde |
   | --- | --- |
   | `EXPO_PUBLIC_DATA_SOURCE` | `supabase` |
   | `EXPO_PUBLIC_SUPABASE_URL` | Project URL från Supabase |
   | `EXPO_PUBLIC_SUPABASE_ANON_KEY` | anon/publishable key från Supabase (aldrig service_role) |
   | `EXPO_PUBLIC_SITE_URL` | `https://cutline.se` (din adress, utan snedstreck på slutet) |
   | `EXPO_PUBLIC_SUPPORT_EMAIL` | `support@cutline.se` |

   Du behöver inga adresser till villkoren. De publiceras automatiskt på samma webbplats:
   - `/integritetspolicy`
   - `/anvandarvillkor`
   - `/frisorvillkor`
4. Klicka **Deploy**. Efter ett par minuter får du en adress som slutar på `.vercel.app`. Öppna den och kontrollera att startsidan visas.
5. Koppla domänen under **Settings → Domains**: lägg till `cutline.se` och `www.cutline.se`, och lägg in DNS-posterna som Vercel visar hos din domänleverantör.
6. Gå till **Deployments** och klicka **Redeploy**, så att sitemap och delningslänkar får rätt adress.
7. Kontrollera att `https://cutline.se/frisor` visar dina områden och att `https://cutline.se/sitemap.xml` listar frisörerna. Visar `/frisor` bara appen, kontrollera att `EXPO_PUBLIC_DATA_SOURCE` är `supabase`.

Varje gång du skickar ny kod till GitHub uppdateras webbsidan automatiskt.

## Steg 5 – Villkoren

1. Fyll i alla `[HAKPARENTESER]` i `docs/legal/`, låt en jurist läsa och skicka ändringen till GitHub.
2. Sidorna uppdateras automatiskt. Bygget varnar i loggen så länge det finns hakparenteser kvar.

## Steg 6 – Syns på Google

### Det här finns redan på sidan

- **En sida per frisör**, `/barber/...`. Google får namn, område, tjänster med priser, betyg och de senaste recensionerna som vanlig text, plus strukturerad data (schema.org `HairSalon`). Det gör att Google kan visa stjärnor och prisnivå i sökresultatet. Sidans titel blir till exempel "Adam Lindqvist – frisör i Södermalm | Cutline".
- **En sida per område**, till exempel `/frisor/sodermalm` med titeln "Frisör Södermalm – 4 frisörer att boka | Cutline". Det är sidorna som kan synas när någon söker "frisör Södermalm". `/frisor` listar alla områden.
- **Sitemap**, `/sitemap.xml`. Den uppdateras av sig själv när frisörer godkänns, ändrar profilen eller stängs av. Google behöver inte vänta på ny kod.
- Frisörer som väntar på godkännande eller är avstängda syns inte. Deras adress svarar "finns inte" och ska inte indexeras.

Allt läses med den publika nyckeln och databasens regler, alltså samma uppgifter som vem som helst kan se i appen. Inga hemliga nycklar används.

### Så kommer du in på Google

1. Gå till **Google Search Console** på search.google.com/search-console.
2. Lägg till domänen `cutline.se` och bekräfta den med DNS-posten som Google visar.
3. Gå till **Sitemaps** och skicka in `https://cutline.se/sitemap.xml`.
4. Testa en frisörsida med **Rich Results Test** på search.google.com/test/rich-results. Den ska hitta "Local business" och, om frisören har recensioner, betyget.
5. Det tar oftast några dagar till ett par veckor innan sidorna dyker upp när man söker. Sök på `site:cutline.se` för att se vad Google har hittat. Under **Indexering → Sidor** i Search Console ser du vilka sidor som är med.

### Tips för bättre placering

- **Fyll i områden konsekvent.** "Södermalm" och "Söder" blir två olika områdessidor. Du ser området på frisören i adminpanelen när du godkänner, och frisören rättar det själv i sin profil.
- **Bra profiler rankar bättre.** Be frisörerna skriva en riktig beskrivning, lägga upp bilder och ha flera tjänster med priser.
- **Recensioner gör skillnad**, både för stjärnorna i sökresultatet och för att kunder klickar.
- **Länka till frisörernas sidor.** Be frisörerna länka till sin Cutline-sida från Instagram och Google Företagsprofil. Varje länk hjälper.
- Om sökningar på "Cutline" ger andra träffar först beror det på att namnet är vanligt.

**Delningsbild:** när någon delar en frisörlänk i Messenger, iMessage eller på LinkedIn visas frisörens bild, namn och område.

## Steg 7 – Testa innan du sprider länken

Gör testerna på en telefon i Safari och i Chrome:

- [ ] Skapa ett kundkonto. Koden kommer via e-post på svenska från din domän.
- [ ] Tillåt platsen. Avstånden till frisörerna stämmer.
- [ ] Skapa ett frisörkonto i ett annat webbläsarfönster eller på en annan telefon. Lägg till tjänster, arbetstider och bilder.
- [ ] Godkänn frisören i adminpanelen. Frisören syns nu i sökningen.
- [ ] Boka som kund. Frisören får ett mejl med en knapp till förfrågan och accepterar. Kunden får ett mejl om bekräftelsen.
- [ ] Stäng av e-postnotiser under Profil och boka igen. Nu ska inget mejl komma.
- [ ] Skicka en chattförfrågan som kund. Frisören får en notis, godkänner och svarar. Prova också att neka en förfrågan.
- [ ] Recensera efter ett genomfört besök, svara som frisör och anmäl en recension. Anmälan syns i adminpanelen.
- [ ] Länkarna till villkoren öppnas.
- [ ] Lägg till sidan på hemskärmen. Ikonen och namnet ser rätt ut.
- [ ] Radera testkontona.

## Steg 8 – Få in frisörer och testa idén

- Bjud in de första frisörerna personligen och hjälp dem skapa profilen, gärna med bra bilder. En tom karta får kunderna att lämna sidan.
- Följ siffrorna i adminpanelens översikt: bokningar, genomförda besök, uteblivna besök och recensioner de senaste 30 dagarna.
- Fråga både frisörer och kunder vad som saknas. Det är det viktigaste du lär dig under testperioden.

## När det är dags för appen

Fortsätt med Del 1, 6 och 7 i [SETUP_GUIDE_SV.md](SETUP_GUIDE_SV.md). Databasen, adminpanelen, villkoren och alla konton är redan på plats, så det som återstår är att bygga apparna och skicka in dem till butikerna. Webbsidan kan fortsätta finnas kvar bredvid.
