"""Build three equivalent manuals and three reports without changing historical releases."""
from pathlib import Path
from datetime import datetime, timezone
import re
import json
import argparse
from docx import Document
from docx.shared import Cm, Pt, RGBColor
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from build_documents import MANUAL as OLD_MANUAL, REPORT as OLD_REPORT, field
from kk_content_0625 import KK_MANUAL, KK_REPORT

ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'docs'/'0.6.25'
VERSION='0.6.25'
OUT.mkdir(parents=True,exist_ok=True)
LANG={
 'kk':dict(author='Қалдарбек Берік Мұратұлы',locale='kk-KZ',manual='Пайдаланушы нұсқаулығы',report='Қосымша туралы есеп',guide='Орнату және толық пайдалану тәртібі',purpose='Мақсаты архитектурасы және жұмыс тәртібі',authorLabel='Автор',version='Нұсқа',date='2026 жылғы 24 қазан',contents='Мазмұны',
   introManual='Бұл нұсқаулық TraderApp бағдарламасын орнатуды, шоттар мен дерек көздерін қосуды, сигнал мен тәуекел есебін пайдалануды, Telegram хабарламаларын реттеуді және фото мұрағатын жүргізуді түсіндіреді. Алдымен бір шот пен бір құралды тексеріп, кейін қажетті модульдерді қосыңыз. Нақты биржалық ордерді пайдаланушы сыртқы терминалда орындайды.',
   introReport='Бұл есеп TraderApp бағдарламасының мақсатын, модульдерін, архитектурасын, дерек ағынын, талдау алгоритмдерін және қаржылық есептерін сипаттайды. Бағдарлама сауда есебін тексеруге және тәртіпті сақтауға көмектеседі. Іске асырылған мүмкіндіктер мен пайдалану шектеулері осы нұсқаға сәйкес берілген.'),
 'ru':dict(author='Калдарбек Берик Муратулы',locale='ru-RU',manual='Руководство пользователя',report='Отчет о приложении',guide='Установка и полное руководство по работе',purpose='Назначение архитектура и работа приложения',authorLabel='Автор',version='Версия',date='24 октября 2026 года',contents='Содержание',
   introManual='Руководство объясняет установку TraderApp, подключение счетов и данных, настройку анализа, Telegram и риска, ведение сделок и фотоархива. Начните с одного счета и инструмента, проверьте результат и затем подключайте нужные модули. Все реальные торговые ордера пользователь размещает самостоятельно во внешнем терминале.',
   introReport='Отчет описывает назначение TraderApp, состав модулей, архитектуру, обработку данных, алгоритмы анализа и финансовые расчеты. Программа помогает проверять учет и дисциплину трейдера. Реализованные возможности и ограничения изложены для текущего выпуска.'),
 'en':dict(author='Kaldarbek Berik Muratuly',locale='en-US',manual='User manual',report='Application report',guide='Installation and complete operating guide',purpose='Purpose architecture and application operation',authorLabel='Author',version='Version',date='24 October 2026',contents='Contents',
   introManual='This manual covers TraderApp installation, account and data connections, analysis, Telegram alerts, risk calculations, trade records and the photo archive. Start with one account and instrument, verify the results and then add the modules you need. The user places all actual trading orders separately in an external terminal.',
   introReport='This report describes TraderApp purposes, modules, architecture, data processing, analysis algorithms and financial calculations. The application supports reviewable accounting and trading discipline. Implemented features and operating limitations are stated for this release.'),
}

def current(collection,kazakh):
    assert len(collection)==len(kazakh)
    return [{**{lang:(title,text.replace('0.6.22',VERSION)) for lang,(title,text) in row.items()},'kk':kazakh[index]} for index,row in enumerate(collection)]

manual=current(OLD_MANUAL,KK_MANUAL)
report=current(OLD_REPORT,KK_REPORT)

def append(section,ru,en):
    for lang,text in [('ru',ru),('en',en)]:
        title,body=section[lang];section[lang]=(title,body+'\n'+text.strip())

# Describe the shipped source and implementation. The proposed Futures-feed and
# net-2R gate changes were cancelled and are deliberately not documented as active.
append(manual[8],'''
## ICT и SMC в текущей версии
ICT 1 и SMC используют общий детектор. Это две привязки к одной модели, а не независимые голоса. Зоны ICT и SMC должны совпадать с направлением закрытой структуры старшего таймфрейма; нейтральное направление не разрешает вход. Одинаковые события ICT и SMC в Telegram объединяются в одно сообщение.
## Отдельный режим H1 M5
В списке на карточке выберите ICT + SMC H1 → M5. H1 задает направление и активную зону, M5 последовательно подтверждает касание, снятие ликвидности с возвратом и последующее закрытие через зафиксированный противоположный уровень структуры. Каждому шагу нужна отдельная закрытая свеча. Таймфреймы этого режима фиксированы.
Вход ориентируется на закрытие подтверждающей M5 свечи. SL берется у экстремума снятия ликвидности; исходный TP равен двум расстояниям риска по цене до расходов. Ожидание ограничено 24 M5 свечами, то есть двумя часами. Готовый вход истекает после трех M5 свечей, то есть 15 минут, и может стать неактуальным раньше по цене или нарушению условий.
Надпись H1 ↓ показывает направление, а не самостоятельный приказ SELL. «Ожидание зоны» предшествует 1/3. Больший таймфрейм не гарантирует прибыль и не увеличивает денежную доходность при неизменном риске автоматически.
''','''
## ICT and SMC in this release
ICT 1 and SMC share a detector. These are two bindings to one model, not independent votes. Their zones must agree with the closed higher-timeframe structure; neutral direction does not permit entry. Telegram combines identical ICT and SMC events into one message.
## Separate H1 M5 mode
Select ICT + SMC H1 → M5 on a watch card. H1 supplies direction and an active zone; M5 sequentially confirms a touch, liquidity sweep and reclaim, then a later close through the frozen opposite structure level. Every step requires a separate completed candle. This mode fixes the timeframe pair.
The reference entry is the confirming M5 close. SL uses the sweep extreme; the initial TP is two price-risk distances before costs. Waiting is bounded by 24 M5 candles, or two hours. An entry expires after three M5 candles, or 15 minutes, and price or invalidated conditions may make it unusable sooner.
H1 ↓ indicates direction, not a standalone SELL instruction. “Waiting for zone” precedes 1/3. A higher timeframe does not guarantee profit or automatically increase cash returns at the same cash risk.
''')
append(manual[10],'''
## Чистое соотношение после расходов
Под ценами Binance-сигнала показана оценка чистого R:R и доли расходов относительно валовой прибыли TP. Она использует введенные в калькулятор комиссии, проскальзывание и резерв funding; фактический тариф вашего Binance-аккаунта автоматически не определяется.
В 0.6.25 чистое R:R не менее 1:2 не является включенным автоматическим фильтром сигналов. Исходный TP не переносится дальше ради достижения такого соотношения. Положительная комиссия уменьшает чистую прибыль и увеличивает полный риск по сравнению с ценовым 2R. Перед исполнением самостоятельно проверьте чистый результат.
''','''
## Net reward to risk after costs
A Binance signal shows estimated net R:R and costs as a share of gross TP profit below its price levels. The estimate uses calculator assumptions for entry and exit fees, slippage and funding; it does not automatically identify your actual Binance fee tier.
Version 0.6.25 does not enforce a minimum net 1:2 signal gate. The original TP is not moved farther away to reach that ratio. Positive fees reduce net reward and increase total risk compared with price-only 2R. Review the net result before execution.
''')

gallery={
'ru':('Фотоархив карточки и календарь сделок','''
## Просмотр карточек
Откройте «Журнал → Архив» и выберите «Графики». Этот вид включен по умолчанию. На карточке показаны фото, инструмент, WIN / LOSS / BE, реализованный результат с валютой, R при известном исходном риске, дата закрытия, стратегия и счет. Процент доходности не подставляется вместо отсутствующего показателя.
Нажмите карточку для полного разбора. «Таблица» возвращает подробные колонки и сортировку. Выбор вида архива сохраняется. Галерея журнала использует те же карточки; дневниковые заметки остаются отдельными записями.
## Добавление фото
1. На карточке без снимка нажмите «Добавить фото». Откроется форма разбора сделки.
2. Нажмите «Загрузить скриншот» или соответствующую кнопку добавления снимка, выберите изображение графика и проверьте предпросмотр.
3. При необходимости заполните описание и заметки, затем сохраните разбор. Закрытие формы без сохранения не прикрепляет фото к сделке.
4. Откройте карточку еще раз и убедитесь, что изображение отображается. В деталях кнопка снимка позволяет заменить его через ту же форму.
Фото прикрепляется вручную и хранится локально. Автоматической съемки при открытии ордера Binance нет. В мастере плана снимок можно добавить до входа. Сам архив показывает закрытые сделки; план или открытая позиция еще не являются закрытой архивной сделкой.
## Календарь под галереей
Календарь использует весь отфильтрованный набор закрытых сделок, а не только текущую страницу карточек. День определяется по дате закрытия с настроенным UTC-смещением. Стрелки переключают месяц; первоначально выбирается месяц последних найденных сделок, а для пустой выборки — текущий месяц.
В одном дне видно до трех превью. Нажмите сделку для подробностей; «Ещё» открывает отфильтрованные сделки этого дня. Валюта результата показана явно, USD и EUR не складываются. Смена страницы карточек не должна уменьшать содержимое календаря.
Снимки необходимо включать в полную резервную копию вместе с базой. CSV экспорт не содержит сами файлы изображений.
'''),
'en':('Photo archive cards and trade calendar','''
## Viewing cards
Open Journal → Archive and select Chart overview. This is the default view. Each card contains its photo, instrument, WIN / LOSS / BE, realised P&L with currency, R when initial risk is known, closing date, strategy and account. A return percentage is not invented when it is unavailable.
Click a card for full details. List overview restores detailed columns and sorting. The archive remembers the selected view. The journal uses the same gallery cards while diary notes remain separate records.
## Adding a photo
1. Click Add photo on a card without a screenshot. This opens the trade review form.
2. Click the screenshot upload control, select a chart image and inspect its preview.
3. Add setup details or notes if needed, then save the review. Closing the form without saving does not attach the image to the trade.
4. Reopen the card and verify the image. The screenshot control in the detail view can replace it through the same form.
Photos are attached manually and stored locally. Opening a Binance order does not automatically capture a chart. The trade-plan wizard can attach a screenshot before entry. The archive itself contains closed trades; a plan or open position is not yet a closed archived trade.
## Calendar below the gallery
The calendar uses the entire filtered set of closed trades, not only the current gallery page. It groups by closing date using the configured UTC offset. Arrows change month; the initial month contains the latest matching trades, or the current month when no trades match.
Each day shows up to three previews. Click a trade for details; More opens the matching trades for that day. Every P&L retains its currency; USD and EUR are not added together. Gallery pagination must not reduce calendar coverage.
Include screenshots with the database in a complete backup. A CSV export does not contain the image files themselves.
'''),
'kk':('Фото мұрағаты карточкалар және мәміле күнтізбесі','''
## Карточкаларды қарау
«Журнал → Мұрағат» бөлімін ашып, «Графиктер» көрінісін таңдаңыз. Ол әдепкіде ашылады. Карточкада фото, құрал, WIN / LOSS / BE, валютасымен іске асқан нәтиже, бастапқы тәуекел белгілі болса R, жабылған күн, стратегия және шот көрсетіледі. Белгісіз табыс пайызы ойдан қосылмайды.
Толық мәлімет үшін карточканы басыңыз. «Кесте» көрінісі толық бағандар мен сұрыптауды қайта ашады. Мұрағаттағы көрініс таңдауы сақталады. Журнал да сол карточкаларды қолданады, ал күнделік мәтіндері жеке жазба болып қалады.
## Фото тіркеу
1. Суреті жоқ карточкадан «Фото қосу» батырмасын басыңыз. Мәмілені талдау формасы ашылады.
2. «Скриншот қосу» батырмасын басып, график суретін таңдаңыз. Алдын ала көрінісін тексеріңіз.
3. Қажет болса сипаттама мен жазба енгізіп, «Талдауды сақтау» батырмасын басыңыз. Сақтамай жабу фотоны мәмілеге байламайды.
4. Карточканы қайта ашып, сурет көрінгенін тексеріңіз. Толық мәліметтегі сурет батырмасымен оны сол форма арқылы ауыстыруға болады.
Фото қолмен тіркеліп, компьютерде сақталады. Binance ордері ашылғанда график автоматты түсірілмейді. Мәміле жоспары шеберінде суретті кіруге дейін қосуға болады. Мұрағат жабылған мәмілелерге арналған; жоспар немесе ашық позиция әлі жабылған мұрағат мәмілесі емес.
## Галерея астындағы күнтізбе
Күнтізбе карточканың бір бетін ғана емес, бүкіл сүзілген жабылған мәміле жиынын пайдаланады. Күн бапталған UTC ығысуымен жабылу уақыты бойынша анықталады. Айды бағыттауыштармен ауыстырыңыз. Алғашқы көрініс соңғы табылған мәміленің айын, бос іріктемеде ағымдағы айды ашады.
Бір күнде үш preview көрінеді. Мәмілені бассаңыз толық мәлімет ашылады, «Тағы» сол күннің толық сүзілген мәмілелерін көрсетеді. Әр нәтиженің валютасы бөлек; USD пен EUR қосылмайды. Карточка бетін ауыстыру күнтізбедегі есепті азайтпайды.
Суреттер базамен бірге толық резервтік көшірмеге кіруі керек. CSV экспорттың ішінде фото файлдарының өзі болмайды.
''')}
manual.insert(14,gallery)
append(report[4],'''
## Изменения подтверждения в 0 6 23 и 0 6 24
Зоны ICT и SMC согласуются с закрытым направлением старшего таймфрейма; нейтральное направление блокирует вход. Модель, ставшая недоступной, отменяет ожидающую последовательность, чтобы не пропустить нарушение стопа. Пресет strategy:template:ict-smc-h1 использует общий ICT-детектор с фиксированными H1 и M5, но имеет отдельный идентификатор для архива и статистики.
Последовательность требует отдельных закрытых свечей для касания, sweep и структурного закрытия. Ждать можно до 24 младших свечей; вход действует до трех младших свечей. В режиме H1 M5 это два часа ожидания и 15 минут актуальности. Изначальный TP остается ценовым 2R до расходов. Однотаймфреймная историческая статистика не равна проверенной доходности этой многотаймфреймной live-последовательности.
''','''
## Confirmation changes in releases 0 6 23 and 0 6 24
ICT and SMC zones agree with the closed higher-timeframe direction; neutral bias blocks entry. An unavailable model cancels its pending sequence so a missed stop breach cannot leave an old setup frozen. The strategy:template:ict-smc-h1 preset uses the shared ICT detector with fixed H1 and M5, while retaining its own archive and statistics identity.
Touch, sweep and structure close require separate completed candles. Waiting is bounded by 24 lower candles and entry validity by three lower candles. H1 M5 therefore means two hours of waiting and 15 minutes of entry validity. Initial TP remains price-only 2R before costs. Single-timeframe historical statistics are not verified profitability of this multi-timeframe live sequence.
''')
append(report[5],'''
В 0.6.25 под уровнями сигнала доступна оценка чистого R:R с учетом заданных комиссий, проскальзывания и funding. Это пользовательские допущения, а не автоматически полученный тариф Binance. Порог чистого R:R 1:2 не включен как автоматический фильтр; TP не сдвигается автоматически для его достижения. Расчет чистого соотношения и принудительный фильтр оповещений имеют разный смысл.
''','''
Version 0.6.25 displays estimated net R:R using the configured fees, slippage and funding. These are user assumptions, not an automatically retrieved Binance fee tier. A minimum net 1:2 gate is not enabled and TP is not automatically moved to reach it. The cost estimate must be distinguished from an enforced alert filter.
''')
append(report[6],'''
Telegram группирует идентичные ICT и SMC события по времени, направлению, зоне, подтверждениям и уровням. Две одинаковые модели не выдаются за два независимых подтверждения. Для нового пресета название ICT + SMC обозначает одну модель; отличающиеся последовательности могут остаться отдельными событиями.
''','''
Telegram groups identical ICT and SMC events by time, direction, zone, confirmations and levels. Duplicate models are not presented as two independent confirmations. The new preset’s ICT + SMC label denotes one model; genuinely different sequences may remain separate events.
''')
append(report[8],'''
## Проверка выпуска 0 6 25
Успешно выполнены 2047 автоматических тестов, lint и сборка TypeScript. Интерфейсный smoke-тест проверил загрузку и сохранение снимка, галерею, календарь всего отфильтрованного набора, пагинацию, фильтры, чтение брокерских данных, исправления ручных записей, русскую и казахскую локализацию, узкое окно и повторный запуск. Тот же сценарий выполнен для упакованного TraderApp.exe с проверкой номера версии. Эти проверки не доказывают рыночную прибыльность или доступ к реальному счету.
Календарь архива группирует весь фильтрованный набор по дате закрытия с заданным UTC-смещением независимо от страницы галереи. Предпросмотр ограничен тремя сделками в день; «Ещё» переводит к полному набору соответствующего дня. Суммы разных валют не смешиваются. Фото прикрепляется вручную и хранится отдельно от CSV экспорта.
''','''
## Release 0 6 25 validation
The release passed 2047 automated tests, lint and TypeScript builds. An isolated UI smoke test checked screenshot upload and persistence, gallery cards, the calendar over the full filtered set, pagination, filters, broker read-only records, manual corrections, Russian and Kazakh localisation, a narrow viewport and restart. The packaged TraderApp.exe passed the same scenario with a version check. These checks do not establish market profitability or real-account access.
The archive calendar groups the full filtered set by closing date using the configured UTC offset, independently of gallery pagination. Previews are bounded to three trades per day; More opens that day’s full matching set. Different currencies remain separate. Photos are manually attached and are not embedded in CSV exports.
''')

def clean_heading(value):
    return re.sub(r'\s+',' ',re.sub(r'[^\w\s]',' ',value).replace('_',' ')).strip()

def table(doc,lines):
    rows=[[cell.strip() for cell in line.strip('|').split('|')] for line in lines]
    glossary=rows[0][0] in ['Term','Термин']
    columns=len(rows[0]); assert all(len(row)==columns for row in rows)
    widths=[4.4,12.2] if columns==2 else [16.6/columns]*columns
    tbl=doc.add_table(rows=0,cols=columns);tbl.autofit=False
    for column,width in zip(tbl.columns,widths):column.width=Cm(width)
    for index,values in enumerate(rows):
        row=tbl.add_row()
        for cell,value,width in zip(row.cells,values,widths):
            cell.width=Cm(width);cell.text=value;cell.vertical_alignment=WD_CELL_VERTICAL_ALIGNMENT.CENTER
            for p in cell.paragraphs:
                if index==0:p.paragraph_format.keep_with_next=True
                p.paragraph_format.space_before=Pt(2 if glossary else 3);p.paragraph_format.space_after=Pt(2 if glossary else 3);p.paragraph_format.line_spacing=1.03
                for run in p.runs:run.font.size=Pt(9.5);run.bold=index==0;run.font.color.rgb=RGBColor(0,0,0)
            pr=cell._tc.get_or_add_tcPr();m=OxmlElement('w:tcMar')
            for edge in ['top','left','bottom','right']:
                item=OxmlElement('w:'+edge);item.set(qn('w:w'),'60' if glossary and edge in ['top','bottom'] else '90');item.set(qn('w:type'),'dxa');m.append(item)
            pr.append(m)
            if index==0:
                shade=OxmlElement('w:shd');shade.set(qn('w:fill'),'E7EFF6');pr.append(shade)
        trpr=row._tr.get_or_add_trPr();trpr.append(OxmlElement('w:cantSplit'))
        if index==0:trpr.append(OxmlElement('w:tblHeader'))
    borders=OxmlElement('w:tblBorders')
    for edge in ['top','left','bottom','right','insideH','insideV']:
        b=OxmlElement('w:'+edge);b.set(qn('w:val'),'single');b.set(qn('w:sz'),'4');b.set(qn('w:color'),'D9D9D9');borders.append(b)
    tbl._tbl.tblPr.append(borders)
    after=doc.add_paragraph();after.paragraph_format.space_after=Pt(2)

def body(doc,text):
    pending=[]
    for line in text.splitlines():
        line=line.strip()
        if not line:continue
        if line.startswith('|'):pending.append(line);continue
        if pending:table(doc,pending);pending=[]
        if line.startswith('## '):doc.add_heading(clean_heading(line[3:]),level=2)
        elif line.startswith('- '):doc.add_paragraph(line[2:],style='List Bullet')
        else:doc.add_paragraph(line)
    if pending:table(doc,pending)

def build(kind,lang,sections):
    meta=LANG[lang];doc=Document();sec=doc.sections[0]
    sec.page_width=Cm(21);sec.page_height=Cm(29.7)
    sec.top_margin=Cm(1.9);sec.bottom_margin=Cm(1.8);sec.left_margin=sec.right_margin=Cm(2.2)
    sec.footer_distance=Cm(.8)
    for name in ['Normal','Title','Subtitle','Heading 1','Heading 2','List Bullet']:
        style=doc.styles[name];style.font.name='Calibri';style.font.color.rgb=RGBColor(0,0,0);style.paragraph_format.widow_control=True
        for border in list(style.element.iter(qn('w:pBdr'))):border.getparent().remove(border)
    doc.styles['Normal'].font.size=Pt(10.5)
    doc.styles['Normal'].paragraph_format.space_after=Pt(5)
    doc.styles['Normal'].paragraph_format.line_spacing=1.06
    doc.styles['Title'].font.size=Pt(30);doc.styles['Subtitle'].font.size=Pt(18);doc.styles['Subtitle'].font.italic=False
    for name,size in [('Heading 1',16),('Heading 2',11.5)]:
        s=doc.styles[name];s.font.size=Pt(size);s.font.bold=True;s.paragraph_format.space_before=Pt(12);s.paragraph_format.space_after=Pt(5);s.paragraph_format.keep_with_next=True
    props=doc.core_properties;props.author=props.last_modified_by=meta['author'];props.title='TraderApp '+meta[kind.lower()]
    props.subject='TraderApp '+VERSION;props.language=meta['locale'];props.comments=''
    props.created=props.modified=datetime(2026,10,24,0,0,0,tzinfo=timezone.utc)
    langnode=doc.styles['Normal'].element.get_or_add_rPr();lng=OxmlElement('w:lang');lng.set(qn('w:val'),meta['locale']);langnode.append(lng)
    logo=ROOT/'branding'/'TraderApp-logo-bw.png'
    if logo.exists():
        image=doc.add_picture(str(logo),width=Cm(1.7));image._inline.docPr.set('descr','TraderApp')
    doc.add_paragraph('TraderApp','Title');doc.add_paragraph(meta[kind.lower()],'Subtitle')
    doc.add_paragraph(meta['guide' if kind=='Manual' else 'purpose'])
    doc.add_paragraph(meta['authorLabel']+'  '+meta['author'])
    doc.add_paragraph(meta['version']+' '+VERSION+'    '+meta['date'])
    doc.add_paragraph(meta['introManual' if kind=='Manual' else 'introReport'])
    doc.add_page_break();doc.add_paragraph(meta['contents'],'Subtitle');field(doc.add_paragraph(),' TOC \\o "1-1" \\h \\z \\u ')
    doc.add_page_break()
    for number,row in enumerate(sections,1):
        title,text=row[lang];doc.add_heading(str(number)+' '+clean_heading(title),level=1);body(doc,text)
    footer=sec.footer.paragraphs[0];footer.alignment=2
    run=footer.add_run('TraderApp '+VERSION+'   |   ');run.font.size=Pt(9);field(footer,' PAGE ')
    update=OxmlElement('w:updateFields');update.set(qn('w:val'),'true');doc.settings.element.append(update)
    path=OUT/f'TraderApp_{kind}_{lang.upper()}.docx';doc.save(path)
    return path

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--language',choices=['kk','ru','en']);parser.add_argument('--kind',choices=['Manual','Report']);args=parser.parse_args()
    languages=[args.language] if args.language else ['kk','ru','en']
    for collection in [manual,report]:
        for row in collection:
            title,text=row['kk'];row['kk']=(title,text.replace('озвучивание','дыбыстау').replace('preview','алдын ала көрініс'))
    paths=[build(kind,lang,sections) for kind,sections in [('Manual',manual),('Report',report)] for lang in languages if not args.kind or args.kind==kind]
    manifest={'version':VERSION,'date':'2026-10-24','authors':{lang:meta['author'] for lang,meta in LANG.items()},'documents':[f'TraderApp_{kind}_{lang.upper()}.docx' for kind in ['Manual','Report'] for lang in ['kk','ru','en']]}
    (OUT/'manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2),encoding='utf-8')
    source_qa=ROOT/'.artifacts'/'documentation-0.6.25';source_qa.mkdir(parents=True,exist_ok=True)
    for kind,sections in [('Manual',manual),('Report',report)]:
        (source_qa/f'{kind.lower()}_source.json').write_text(json.dumps(sections,ensure_ascii=False,indent=2),encoding='utf-8')
    print('\n'.join(str(p) for p in paths))
