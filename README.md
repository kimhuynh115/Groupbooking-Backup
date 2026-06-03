# GroupBooking - VJ Fare Average OCR Tool

## Files
- index.html
- style.css
- app.js
- api/auth.js
- api/users.js
- api/history.js
- api/telegram.js
- data/route-master.json
- supabase-schema.sql

## Features
- Runs on Vercel
- Shared login/user management through Supabase when configured
- User management
- OCR 2 legs
- Fare average calculation
- Shared OCR history through Supabase when configured
- Export JSON
- Export Excel
- Telegram group notification through Vercel environment variables

## Supabase Config
Run `supabase-schema.sql` in the Supabase SQL Editor, then set these Vercel environment variables:

```env
SUPABASE_URL=your_supabase_project_url
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key
```

When Supabase is configured, users, history, and request numbers are shared across computers. The first Supabase login creates the default admin user if the users table is empty.

## Telegram Config
Set these environment variables in the Vercel project:

```env
TELEGRAM_BOT_TOKEN=your_bot_token
TELEGRAM_CHAT_ID=your_group_chat_id
```

The browser sends OCR results to `/api/telegram`. The bot token stays on Vercel and is not exposed in `app.js`.

## Notes
If Supabase is not configured, the app falls back to browser localStorage.
Use Export JSON or Export Excel regularly to backup data.

## Route Master Data
- Route master data is stored in `data/route-master.json`.
- Store routes as uppercase 3-letter IATA pairs, for example `HAN-TPE`.
- Add one object per direction. If both directions are valid, store both `HAN-TPE` and `TPE-HAN`.
- The route master can be used later to validate OCR route extraction and correct airport-code OCR mistakes.
- The route-list image provided in chat was too narrow to transcribe safely. Replace or extend the sample routes in `data/route-master.json` with the full route list from text, CSV, Excel, or a clearer screenshot.

## OCR Fare Parsing Notes
- Current browser OCR engine is Tesseract.js. It is free and runs fully in the browser, but it is less accurate than paid OCR APIs such as Google Vision, Azure Computer Vision, or AWS Textract.
- The app uses OCR post-processing rules to correct common fare-table mistakes before calculation.
- Fare rows are parsed by `Eco fare class + fare with 2 decimals + availability`.
- This supports VND rows such as `1,990,000.00 52` and non-VND rows such as `6,436.91 51`.
- The `Currency` input is required before OCR. The app uses the selected currency for calculation and compares it against the OCR currency from each image.
- If OCR cannot read a valid currency, or if OCR currency does not match the selected `Currency`, calculation stops and the user must correct the selected currency or image.
- Currency is read from the 3-letter code immediately after `Total Cost`; route airport codes in section `2 - Legs` are ignored for currency detection.
- If full-image OCR misses or misreads the currency, the app runs a second OCR pass on the top-right `Total Cost` area before showing a currency error.
- Allowed currency codes and OCR priority order are `EUR`, `VND`, `USD`, `THB`, `SGD`, `INR`, `AUD`, `CNY`, `JPY`, `TWD`, `KRW`, `MYR`, `HKD`, and `IDR`.
- Currency OCR accepts only the whitelist above. Use `INR` for India Rupee and `HKD` for Hong Kong Dollar; `IND` and `HKG` are not valid currency codes.
- Common OCR currency mistakes are corrected, for example `Total Cost Tw` is treated as `TWD`, and `ONY`, `0NY`, or `QNY` after `Total Cost` is treated as `CNY`.
- Flight route is read from the blue highlighted row in section `2 - Legs` when it can be detected. If the highlighted row cannot be read, the app falls back to all route rows OCR can read from section `2 - Legs`.
- Common OCR airport-code mistakes are corrected, for example `LON` in a highlighted ICN row is treated as `ICN`, and `HEG` or `HRG` is treated as `HKG`.
- History supports search filtering, currency filtering, and pagination with `10`, `20`, or `30` rows per page.
- The OCR parser does not rely on the combinability value after availability because OCR may read it as `Y`, `v`, `;`, `x`, `5`, or another noisy character.
- Common fare-class OCR mistakes are corrected, for example `81_ECO` or `8I_ECO` is treated as `B1_ECO`.
- Amounts use international separators: comma for thousands and dot for decimals.
- VND is shown without decimals, for example `1,000,000 VND`.
- Other currencies are shown with 2 decimals, for example `6,883.46 USD`, `1,234.00 JPY`, or `1,234.00 KRW`.
- Round-trip averages and selected totals are not calculated when the two OCR images have different currencies.

## Fare Selection Screen Reference
- Route/flight leg: prefer the blue highlighted row in section `2 - Legs`. If the blue row cannot be detected, include every route row OCR can read from section `2 - Legs`.
- Currency: read from the top-right currency code after `Total Cost`.
- Fare table: read from section `3 - Fares`.
- Fare class: only these Eco inventory rows are used: `E1_ECO`, `A1_ECO`, `Z1_ECO`, `W1_ECO`, `U1_ECO`, `J1_ECO`, `I1_ECO`, `B1_ECO`, `H1_ECO`, `K1_ECO`, `L1_ECO`, `M1_ECO`, `N1_ECO`, `O1_ECO`, `Q1_ECO`, `S1_ECO`, `T1_ECO`, and `R1_ECO`.
- Fare amount: read from the `Actual Fare` column.
- Seat inventory: read from the `Availability` column.
- Valid seat inventory rows must have availability from `1` to `388`; rows with availability `0` are ignored.
- Usable rows: in the fare-selection screen, the normal usable Eco inventory rows are black text rows. Red rows usually have zero availability or promo/non-usable inventory and do not add seats to the average calculation.
- Calculation order: inventory is consumed from the lowest fare to the highest fare using cumulative availability buckets. Example: if `W1_ECO` has availability `44`, pax up to that bucket should use `W1_ECO` before moving to `U1_ECO`.
- Non-Eco families such as Deluxe, SkyBoss, and Business are ignored for the Eco average calculation.
