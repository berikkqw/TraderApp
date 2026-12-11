# TraderApp documentation 0.6.25

Current application: **0.6.26**. See the [licensing and activation supplement](LICENSING.md) for per-computer keys, owner commands and secure backup. The Word documents below remain the 0.6.25 feature manuals.

Author: **Калдарбек Берик Муратулы / Kaldarbek Berik Muratuly**  
Native name: Қалдарбек Берік Мұратұлы  
Date: 24 October 2026

## Word documents

- [Қазақша толық нұсқаулық](0.6.25/TraderApp_Manual_KK.docx) — 12 pages
- [Қосымша туралы қазақша есеп](0.6.25/TraderApp_Report_KK.docx) — 7 pages
- [Полное руководство пользователя](0.6.25/TraderApp_Manual_RU.docx) — 16 pages
- [Отчет о приложении](0.6.25/TraderApp_Report_RU.docx) — 10 pages
- [Complete user manual](0.6.25/TraderApp_Manual_EN.docx) — 14 pages
- [Application report](0.6.25/TraderApp_Report_EN.docx) — 9 pages
- [All six Word documents](0.6.25/TraderApp_Documentation_0.6.25_KK_RU_EN.zip)

The manuals cover installation, updates, navigation, manual/prop accounts, exchange
and broker connections, candle sources, ICT confirmation, Telegram, risk sizing,
account protection, plans, statistics, journal, calendar, local AI, microphone,
troubleshooting and backup. Release 0.6.25 includes the H1 to M5 preset, shared
ICT and SMC confirmation, the net-cost estimate, photo archive cards and the
filtered trade calendar. Crypto analysis still uses Spot candles, and minimum
net 1:2 is not an enabled alert gate. The reports separately describe purpose, architecture,
data flow, algorithms, financial calculations, safety boundaries and maintenance.

## Maintenance

Editable content and the document builder are in `source/`. Use the resolved Codex
workspace Python runtime with `python-docx` to run `source/build_documents_0625.py`.
Kazakh content is in `source/kk_content_0625.py`; Russian and English baseline
content remains in the historical source modules and is updated by the current builder.
Run `source/render_word_0625.ps1` directly in PowerShell 7 to update fields and
export review PDFs using a separate hidden Word instance. The packaged DOCX
renderer has no bundled LibreOffice on this Windows host; `source/render_pages_0625.py`
uses its rasterizer with the native Word PDFs. Review every page after layout changes.
Generated review files remain under `.artifacts/documentation-0.6.25` and are not
release documents.

Older README and installation notes are preserved under `history/` for traceability.
They describe earlier releases and must not override the current user manuals.
