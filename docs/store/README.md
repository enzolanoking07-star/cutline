# Store listing kit

Everything needed to fill in App Store Connect and Google Play Console for Cutline 1.0.

| File | What it is |
| --- | --- |
| [sv.md](sv.md) | Swedish listing (primary language) |
| [en.md](en.md) | English listing |
| [check-limits.py](check-limits.py) | Checks every field against the store's character limit: `python3 docs/store/check-limits.py` |
| `assets/feature-graphic.png` | Google Play feature graphic, 1024 × 500 |
| `assets/icon-512.png` | Google Play hi-res icon, 512 × 512 |
| `mobile/assets/icon.png` | App icon, 1024 × 1024, no transparency (App Store marketing icon) |

The app icon, Android adaptive icon (foreground, background, monochrome), splash screen and favicon live in
`mobile/assets/` and are wired up in `mobile/app.json`. The sources are generated from one drawing of the mark
(a "C" split by a thin champagne cut line on near-black, `#0A0A0B` / `#F4F1EA` / `#E8D5B0`).

## Settings to choose in the consoles

| Setting | App Store | Google Play |
| --- | --- | --- |
| Primary language | Swedish | Swedish (sv-SE) |
| Category | Lifestyle (secondary: Health & Fitness, optional) | Beauty |
| Price | Free | Free |
| Availability | Sweden first | Sweden first |
| Age rating | 4+ (no objectionable content; user-generated reviews are moderated and can be reported) | Questionnaire: user-generated content with reporting = yes; everything else no |
| Ads | None | Contains ads: no |

URLs you need before submitting (not created yet): privacy policy, terms of use, support page or support
email, marketing site (optional).

## App Review notes (Apple) and app access (Google)

Production has no demo accounts (`seed.sql` is not run there). Before submitting, create one customer and one
approved barber account in production for the reviewers and enter them in the console's sign-in fields, never
in this repository. Suggested note:

```
Cutline connects customers with independent barbers in Stockholm. Browsing works without an account.
To test booking: sign in with the customer account, open Utforska (Explore), choose a barber, pick a service and time and
send the request. To see the barber side, sign in with the barber account, open Översikt (Dashboard) > the bell (Notiser) and
tap Acceptera (Accept). Payment is made directly to the barber at the appointment; there are no in-app purchases.
The app is in Swedish. Accounts can be deleted in Profil > Radera konto (Profile > Delete account).
```

## Privacy answers

What the app sends to the backend, from the code (check again if features change, for example when card
payments or BankID are switched on).

| Data | Why | Linked to user | Apple category | Google Play category |
| --- | --- | --- | --- | --- |
| Name, email, phone (optional) | Account, bookings | Yes | Contact Info | Personal info |
| Profile and portfolio photos | Shown on profiles | Yes | Photos or Videos | Photos and videos |
| Reviews, replies, reports, booking notes | App features | Yes | Other User Content | App activity: other user-generated content |
| Booking history | App features | Yes | Purchase History* | App activity: other actions |
| Location while using the app (balanced accuracy) | Sorting barbers by distance; sent with each search and **not stored** | No | Precise Location** | Approximate location** |
| Push token | Notifications | Yes | Device ID | Device or other IDs |
| Profile views (one count per viewer, barber and day) | Barber statistics | Yes | Product Interaction | App activity: app interactions |

\* Bookings are paid at the appointment, so "Purchase History" is optional; declaring it is the cautious choice.
\** Apple does not count data used only to serve a request in real time as collected. Declaring location anyway
is the cautious choice; if you do, mark it "not used for tracking" and "not linked".

- No tracking, no ads, no data sold. App Tracking Transparency is not needed.
- Data is encrypted in transit (HTTPS).
- Users can delete their account in the app (Google requires a web link for deletion requests too: add a
  page or email address for this).
- Card details, when payments are switched on, are handled by Stripe and never reach Cutline's servers.

## Screenshots (still to do)

Required sizes: App Store 6.9" (1320 × 2868) and optionally 13" iPad; Google Play at least 2 phone screenshots.
Take them from a production build with real barbers, not the demo data, so that the listing shows real people.
Suggested five: Home with barbers near you, Explore with filters, a barber profile, choosing a time, and
booking confirmed.
