from pathlib import Path
from datetime import datetime, timezone
from docx import Document
from docx.shared import Cm, Pt, RGBColor
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
import json

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'docs' / '0.6.22'
OUT.mkdir(parents=True, exist_ok=True)
MANUAL, REPORT = [], []

def section(collection, ru_title, en_title, ru, en):
    collection.append({'ru': (ru_title, ru.strip()), 'en': (en_title, en.strip())})

def field(paragraph, instruction):
    run = paragraph.add_run()
    start = OxmlElement('w:fldChar'); start.set(qn('w:fldCharType'), 'begin'); run._r.append(start)
    text = OxmlElement('w:instrText'); text.set(qn('xml:space'), 'preserve'); text.text = instruction; run._r.append(text)
    separator = OxmlElement('w:fldChar'); separator.set(qn('w:fldCharType'), 'separate'); run._r.append(separator)
    run.add_text('1')
    end = OxmlElement('w:fldChar'); end.set(qn('w:fldCharType'), 'end'); run._r.append(end)

def table(doc, lines):
    rows = [line.split('|') for line in lines]
    compact_glossary = rows[0][0].strip() == 'Термин'
    tbl = doc.add_table(rows=1, cols=len(rows[0]))
    tbl.autofit = False
    for cell in tbl.rows[0].cells: cell.width = Cm(16.6 / len(rows[0]))
    for i, row in enumerate(rows):
        cells = tbl.rows[0].cells if i == 0 else tbl.add_row().cells
        for cell, value in zip(cells, row):
            cell.text = value.strip()
            for p in cell.paragraphs:
                p.paragraph_format.space_after = Pt(2 if compact_glossary else 4)
                p.paragraph_format.space_before = Pt(2 if compact_glossary else 4)
                for run in p.runs: run.font.size = Pt(9.5); run.bold = i == 0
            pr = cell._tc.get_or_add_tcPr()
            margins = OxmlElement('w:tcMar')
            for edge in ['top', 'left', 'bottom', 'right']:
                item = OxmlElement('w:' + edge); item.set(qn('w:w'), '60' if compact_glossary and edge in ['top','bottom'] else '90'); item.set(qn('w:type'), 'dxa'); margins.append(item)
            pr.append(margins)
            if i == 0:
                shade = OxmlElement('w:shd'); shade.set(qn('w:fill'), 'E7EFF6'); pr.append(shade)
        trpr = tbl.rows[i]._tr.get_or_add_trPr()
        no_split = OxmlElement('w:cantSplit'); trpr.append(no_split)
        if i == 0:
            repeat = OxmlElement('w:tblHeader'); trpr.append(repeat)
    borders = OxmlElement('w:tblBorders')
    for edge in ['top', 'left', 'bottom', 'right', 'insideH', 'insideV']:
        b = OxmlElement('w:' + edge); b.set(qn('w:val'), 'single'); b.set(qn('w:sz'), '4'); b.set(qn('w:color'), 'D9D9D9'); borders.append(b)
    tbl._tbl.tblPr.append(borders)
    doc.add_paragraph().paragraph_format.space_after = Pt(0)

def body(doc, text):
    pending = []
    for line in text.splitlines():
        line = line.strip()
        if not line: continue
        if line.startswith('|'):
            pending.append(line.strip('|')); continue
        if pending: table(doc, pending); pending = []
        if line.startswith('## '): doc.add_heading(line[3:], level=2)
        elif line.startswith('- '): doc.add_paragraph(line[2:], style='List Bullet')
        else: doc.add_paragraph(line)
    if pending: table(doc, pending)

def build(kind, lang, sections):
    ru = lang == 'ru'
    doc = Document()
    sec = doc.sections[0]
    sec.page_width = Cm(21); sec.page_height = Cm(29.7)
    sec.top_margin = Cm(2); sec.bottom_margin = Cm(1.9); sec.left_margin = Cm(2.2); sec.right_margin = Cm(2.2)
    sec.header_distance = Cm(.8); sec.footer_distance = Cm(.9)
    for name in ['Normal', 'Title', 'Subtitle', 'Heading 1', 'Heading 2', 'List Bullet']:
        style = doc.styles[name]; style.font.name = 'Calibri'; style.font.color.rgb = RGBColor(0,0,0)
        style.paragraph_format.widow_control = True
    normal = doc.styles['Normal']; normal.font.size = Pt(11)
    normal.paragraph_format.space_after = Pt(6); normal.paragraph_format.line_spacing = 1.08
    doc.styles['Title'].font.size = Pt(30)
    doc.styles['Subtitle'].font.size = Pt(17)
    doc.styles['Subtitle'].font.italic = False
    for style in doc.styles:
        for border in list(style.element.iter(qn('w:pBdr'))):
            border.getparent().remove(border)
    for name, size in [('Heading 1', 17), ('Heading 2', 12)]:
        style = doc.styles[name]; style.font.size = Pt(size); style.font.bold = True
        style.paragraph_format.space_before = Pt(14); style.paragraph_format.space_after = Pt(6)
        style.paragraph_format.keep_with_next = True
    author = 'Калдарбек Берик Муратулы' if ru else 'Kaldarbek Berik Muratuly'
    title = ('Руководство пользователя' if ru else 'User manual') if kind == 'Manual' else ('Отчет о приложении' if ru else 'Application report')
    props = doc.core_properties
    props.author = author; props.last_modified_by = author; props.title = 'TraderApp ' + title
    props.subject = 'TraderApp 0.6.22'; props.language = 'ru-RU' if ru else 'en-US'
    props.created = props.modified = datetime(2026,10,24,0,0,0,tzinfo=timezone.utc)
    props.comments = ''
    logo = ROOT / 'branding/TraderApp-logo-bw.png'
    if logo.exists():
        pic = doc.add_picture(str(logo), width=Cm(2))
        pic._inline.docPr.set('descr', 'TraderApp monochrome logo')
    doc.add_paragraph('TraderApp', 'Title')
    doc.add_paragraph(title, 'Subtitle')
    doc.add_paragraph(('Установка и полное руководство по работе' if ru else 'Installation and complete operating guide') if kind == 'Manual' else ('Назначение архитектура и работа приложения' if ru else 'Purpose architecture and application operation'))
    doc.add_paragraph(('Автор  ' if ru else 'Author  ') + author)
    doc.add_paragraph(('Версия 0.6.22  •  24 октября 2026 года' if ru else 'Version 0.6.22  •  24 October 2026'))
    intro = ('Руководство объясняет, как установить TraderApp, подключить счета и данные, настроить анализ и уведомления, вести сделки и проверять риск. Начните с установки и одного счета, затем подключайте нужные сервисы. Все действия на бирже пользователь выполняет самостоятельно.' if ru else 'This guide explains how to install TraderApp, connect accounts and data, configure analysis and alerts, record trades and assess risk. Start with installation and one account, then connect the services you need. The user performs all exchange trading actions separately.') if kind == 'Manual' else ('TraderApp объединяет торговый журнал, анализ графиков и контроль риска в локальном приложении Windows. Отчет описывает назначение модулей, обработку данных, расчеты, архитектуру и ограничения версии 0.6.22. Приложение предназначено для поддержки решений и дисциплины трейдера.' if ru else 'TraderApp combines a trading journal, chart analysis and risk monitoring in a local Windows application. This report describes module purposes, data processing, calculations, architecture and limitations in version 0.6.22. The application supports trader decisions and discipline.')
    doc.add_paragraph(intro)
    doc.add_paragraph(('Сопутствующий документ  Отчет о приложении' if ru else 'Companion document  Application report') if kind == 'Manual' else ('Сопутствующий документ  Руководство пользователя' if ru else 'Companion document  User manual'))
    doc.add_page_break()
    doc.add_paragraph('Содержание' if ru else 'Contents', style='Subtitle')
    field(doc.add_paragraph(), ' TOC \\o "1-1" \\h \\z \\u ')
    doc.add_page_break()
    for i, entry in enumerate(sections, 1):
        title, text = entry[lang]
        doc.add_heading(f'{i} {title}', level=1)
        body(doc, text)
    footer = sec.footer.paragraphs[0]; footer.alignment = 2
    r = footer.add_run('TraderApp 0.6.22   |   '); r.font.size = Pt(9)
    field(footer, ' PAGE ')
    settings = doc.settings.element
    update = OxmlElement('w:updateFields'); update.set(qn('w:val'), 'true'); settings.append(update)
    filename = OUT / f'TraderApp_{kind}_{lang.upper()}.docx'
    doc.save(filename)
    return str(filename)

exec((Path(__file__).parent / 'manual_content.py').read_text(encoding='utf-8'))
exec((Path(__file__).parent / 'report_content.py').read_text(encoding='utf-8'))
if __name__ == '__main__':
    paths = [build(kind, lang, data) for kind, data in [('Manual', MANUAL), ('Report', REPORT)] for lang in ['ru', 'en']]
    (OUT / 'manifest.json').write_text(json.dumps({'version':'0.6.22','author':{'ru':'Калдарбек Берик Муратулы','en':'Kaldarbek Berik Muratuly'},'documents':paths}, ensure_ascii=False, indent=2), encoding='utf-8')
    print('\n'.join(paths))
