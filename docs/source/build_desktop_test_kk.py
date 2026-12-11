from pathlib import Path
from docx import Document
from docx.shared import Inches, Pt, RGBColor
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_CELL_VERTICAL_ALIGNMENT
from docx.oxml import OxmlElement
from docx.oxml.ns import qn

ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'docs/labs/TraderApp_Desktop_Test_Report_KK.docx'
d=Document();s=d.sections[0]
s.page_width=Inches(8.5);s.page_height=Inches(11)
s.top_margin=s.bottom_margin=Inches(.7);s.left_margin=s.right_margin=Inches(.8)
for name in ['Normal','Title','Heading 1','Heading 2']:
 st=d.styles[name];st.font.name='Calibri';st.font.color.rgb=RGBColor(0,0,0)
 for border in list(st.element.iter(qn('w:pBdr'))):border.getparent().remove(border)
d.styles['Normal'].font.size=Pt(11)
d.styles['Normal'].paragraph_format.line_spacing=1.08
d.styles['Normal'].paragraph_format.space_after=Pt(7)
d.styles['Title'].font.size=Pt(25)
d.styles['Heading 1'].font.size=Pt(18)
d.styles['Heading 2'].font.size=Pt(13)
d.core_properties.author='Қалдарбек Берік Мұратұлы'
d.core_properties.title='TraderApp жобасын мобильді қосымшаға көшіру туралы түсіндірме есеп'
d.core_properties.language='kk-KZ'
footer=s.footer.paragraphs[0];footer.alignment=2;footer.add_run('TraderApp  •  ')
field=OxmlElement('w:fldSimple');field.set(qn('w:instr'),'PAGE');footer._p.append(field)
def p(text):return d.add_paragraph(text)
def h(text):d.add_heading(text,2)
def page(title):d.add_page_break();d.add_heading(title,1)
def table(head,rows,widths):
 t=d.add_table(rows=1,cols=len(head));t.alignment=WD_TABLE_ALIGNMENT.CENTER;t.autofit=False
 for c,w in zip(t.columns,widths):c.width=Inches(w)
 for row in [head,*rows]:
  cells=t.rows[0].cells if row is head else t.add_row().cells
  for c,value,w in zip(cells,row,widths):c.text=value;c.width=Inches(w);c.vertical_alignment=WD_CELL_VERTICAL_ALIGNMENT.CENTER
 for i,row in enumerate(t.rows):
  row._tr.get_or_add_trPr().append(OxmlElement('w:cantSplit'))
  if i==0:row._tr.get_or_add_trPr().append(OxmlElement('w:tblHeader'))
  for cell in row.cells:
   pr=cell._tc.get_or_add_tcPr();b=OxmlElement('w:tcBorders')
   for edge in ['top','left','bottom','right']:
    e=OxmlElement('w:'+edge);e.set(qn('w:val'),'single');e.set(qn('w:sz'),'4');e.set(qn('w:color'),'D9D9D9');b.append(e)
   pr.append(b);mar=OxmlElement('w:tcMar')
   for edge in ['top','left','bottom','right']:
    e=OxmlElement('w:'+edge);e.set(qn('w:w'),'90');e.set(qn('w:type'),'dxa');mar.append(e)
   pr.append(mar)
   sh=OxmlElement('w:shd');sh.set(qn('w:fill'),'E8EBEF' if i==0 else 'FFFFFF');pr.append(sh)
   for para in cell.paragraphs:
    para.paragraph_format.space_after=Pt(3)
    for run in para.runs:run.font.size=Pt(10);run.bold=i==0
 p('')

import json
r=json.loads((ROOT/'.artifacts/desktop-report-tests.json').read_text(encoding='utf-8'))
d.core_properties.title='TraderApp компьютерлік қосымшасын тестілеу туралы есеп'
d.add_picture(str(ROOT/'branding/TraderApp-logo-bw.png'),width=Inches(1.2))
d.add_paragraph('TraderApp компьютерлік қосымшасын тестілеу',style='Title')
p('Бағдарламаның жұмыс қабілетін тексеру туралы есеп')
h('Автор');p('Қалдарбек Берік Мұратұлы')
p('Оқу орны ____________________\nТоп ____________________\nОқытушы ____________________')
p('Нұсқа 0.6.28\nТестілеу күні 2026 жылғы 19 қараша\nОрта Windows компьютеріндегі Electron қосымшасы')
h('Қысқаша нәтиже')
p(f'Жоба сәтті жиналды. {len(r["testResults"])} файлдағы {r["numTotalTests"]} автоматты тесттің барлығы өтті. Қосымша компьютерде іске қосылып, негізгі навигация, ішкі бөлімдер, тіл ауыстыру, баптауды сақтау және IPC сұраныстарын тексеру сценарийлері орындалды.')
p('Есеп қосымшаның жергілікті жұмыс қабілетін сипаттайды. Биржаға нақты ордер жіберу, сауда табыстылығы, тәулік бойы үздіксіз жұмыс және орнатқыш арқылы таза компьютерге орнату осы тексеруге кірмейді.')
page('1 Тестілеудің мақсаты мен ортасы')
h('Мақсаты')
p('TraderApp жобасының компьютерде іске қосылуын, интерфейс бөлімдерінің қолжетімділігін, баптаулардың сақталуын және автоматты тесттердегі бизнес ережелердің орындалуын тексеру. Нәтижені қайталауға болатын командалармен және экран суреттерімен бекіту.')
table(['Сипаттама','Мәні'],[
('Қосымша','TraderApp 0.6.28'),('Операциялық жүйе','Windows, жергілікті компьютер'),('Технологиялар','Electron 44.7.0, React 19.3.0, TypeScript, SQLite'),('Орындау ортасы','Node.js 24.21.0'),('Тест құралдары','Vitest және Playwright Electron'),('Тест деректері','Жеке уақытша профиль; пайдаланушының негізгі дерекқоры өзгертілмеді'),('Тексерілген жинақ','Жоба кодынан npm run build арқылы алынған жинақ')],[2,4.9])
h('Тестілеу тәсілі')
p('Алдымен TypeScript тексеруі және өндірістік жинақтау орындалды. Кейін толық автоматты тест жиынтығы іске қосылды. Соңында Playwright арқылы нақты Electron терезесі ашылып, интерфейстегі әрекеттер орындалды. Қосымша жабылып, сол уақытша профильмен қайта ашылғаннан кейін баптаудың сақталуы тексерілді.')
h('Нәтижені бағалау')
p('Өтті мәртебесі тек орындалған тексеруге қойылады. Экранның ашылуы оның барлық функциясы толық тексерілді дегенді білдірмейді. Автоматты сценарийдегі нәтижелер нақты биржаға қосылудың немесе болашақ сауда пайдасының дәлелі ретінде қолданылмайды.')
page('2 Автоматты тексеру нәтижелері')
table(['Тексеру','Нақты нәтиже','Мәртебе'],[
('npm run build','TypeScript, Electron және Vite жинақтауы аяқталды','Өтті'),
('Vitest толық жиынтығы',f'{r["numTotalTests"]} тест; {r["numFailedTests"]} қате; {len(r["testResults"])} файл','Өтті'),
('Қазіргі интерфейстің smoke тесті','Electron ашылды, навигация және баптаулар тексерілді','Өтті'),
('Бұрынғы scripts/smoke.mjs','12 батырма күткенде қазіргі интерфейсте 5 батырма табылды','Өтпеді')],[2.25,3.6,1.05])
h('Ескі тесттегі сәйкессіздік')
p('Бұрынғы сценарий әр бетті негізгі навигациядағы жеке батырма деп қабылдайды. Қазіргі интерфейсте төрт топ және баптаулар бар: ішкі беттер топтың қойындылары арқылы ашылады. Сондықтан ескі тест 5 !== 12 шартында тоқтады. Бұл нәтиже жасырылмады және сәтті тексерулер санына қосылмады.')
p('Есеп үшін scripts/desktop-report-smoke.mjs сценарийі жасалды. Ол қазіргі бес негізгі бағытты және төрт топтағы үш ішкі қойындыны аралайды. Тіл, SQLite сақтау, жарамсыз сұраныстарды қабылдамау және renderer оқшаулау тексерулері сақталды. Ескі жалпы smoke сценарийін бөлек жаңарту қажет.')
h('Автоматты тесттердің қамтуы')
p('Толық жиынтықта шоттар, архив, IPC, есептеулер, стратегиялар, сигналды растау, тәуекел және басқа модульдерге арналған тесттер бар. Жоба құрамындағы мобильді модуль тесттері де осы жалпы санға кіреді. Сондықтан 2081 саны тек компьютер интерфейсіндегі әрекеттер саны емес.')
h('Орындау ерекшелігі')
p('Алғашқы оқшауланған іске қосуда Electron процесі ашылмады. Жергілікті қолданбаны іске қосуға мүмкіндік беретін ортада қайталанған тексеруде терезе ашылып, ағымдағы smoke сценарийі аяқталды.')
page('3 Интерфейсті тексеру хаттамасы')
table(['ID','Әрекет және күтілетін нәтиже','Нәтиже'],[
('T01','Electron іске қосылғанда негізгі тақырып пен терезе көрінуі','Өтті'),
('T02','Төменгі панельдегі 5 негізгі бағытқа өту','Өтті'),
('T03','4 топтағы 3 қойындыны кезекпен ашу; тақырып көрінуі','Өтті'),
('T04','Баптаулардағы тілді орысшадан қазақшаға ауыстыру','Өтті'),
('T05','HTML тілінің kk болып өзгеруі және SQLite баптауының kk мәнін қайтаруы','Өтті'),
('T06','Қосымшаны қайта ашқанда қазақ тілінің сақталуы','Өтті'),
('T07','Жарамсыз тіл коды мен бос payload сұранысын қабылдамау','Өтті'),
('T08','Тіркелмеген IPC арнасын шақырғанда қатемен қайтару','Өтті'),
('T09','Renderer ішінде window.require және window.process қолжетімсіз болуы','Өтті'),
('T10','Сценарий барысында ұсталған pageerror тізімінің бос болуы','Өтті')],[.5,5.4,1])
h('Орындалу мысалы')
p('Баптауларда Қазақша таңдалды. Интерфейстің тілі өзгерді, settings:get нәтижесінде language мәні kk болды. Қосымша жабылып қайта ашылды. Таңдалған тіл kk күйінде қалды. Осы сценарий интерфейстегі әрекеттің жергілікті дерекқорға жазылып, келесі іске қосуда оқылатынын растайды.')
h('Қамту шегі')
p('Ішкі қойындылар үшін ашылу мен тақырыптың көрінуі тексерілді. Әр форманы толық толтыру, барлық сыртқы интеграция және ұзақ жүктеме осы UI сценарийіне кірмейді. T09 толық қауіпсіздік аудитін алмастырмайды.')
page('4 Жұмыс істеп тұрған қосымшаның көрінісі')
d.add_picture(str(ROOT/'.artifacts/report-dashboard.png'),width=Inches(6.2))
p('1-сурет. Тест кезінде ашылған TraderApp негізгі терезесі. Уақытша профильде шот пен мәміле деректері енгізілмегендіктен бос күй көрсетіледі.')
d.add_picture(str(ROOT/'.artifacts/settings-kk.png'),width=Inches(6.2))
p('2-сурет. Қазақ тілі таңдалған баптаулар беті. Төменгі навигация және демо-бот баптауы көрінеді. Демо-боттың көрінуі оның осы тексеруде сауда жасағанын білдірмейді.')
page('5 Қорытынды және қайталау тәртібі')
h('Қорытынды')
p('TraderApp 0.6.28 компьютерлік жинағы іске қосылады. Негізгі және ішкі бөлімдерге өту, қазақша интерфейске ауысу, баптауды жергілікті дерекқорда сақтау және қайта оқу тексерілді. Толық автоматты жиынтықтағы 2081 тест сәтті өтті. Осы дәлелдер тексерілген жергілікті сценарийлер бойынша бағдарламаның жұмыс қабілетін растайды.')
h('Қалған тексерулер')
for text in ['1. Ескі жалпы UI smoke сценарийін қазіргі топталған навигацияға бейімдеу.', '2. Орнатқышты таза Windows ортасында орнатып, іске қосу және жоюды тексеру.', '3. Сыртқы сервистердің қосылуын бөлек тест шоттарымен тексеру; нақты ақшамен операция жасау бұл есепке кірмейді.', '4. Ұзақ жұмыс, желінің үзілуі, қалпына келуі және жүктеме жағдайларын жеке хаттамамен тексеру.']:p(text)
h('Қайталау командалары')
for text in ['npm run build','npm test -- --reporter=json --outputFile=.artifacts/desktop-report-tests.json','node scripts/desktop-report-smoke.mjs']:p(text)
h('Дәлел файлдары')
p('Жоба түбіріне қатысты жолдар:')
for text in ['.artifacts/desktop-report-build.log','.artifacts/desktop-report-tests.json','.artifacts/desktop-report-smoke.log — ескі сценарийдің қатесі','.artifacts/desktop-report-current-smoke.log — қазіргі сценарий нәтижесі','scripts/desktop-report-smoke.mjs — қайталанатын интерфейс тексеруі']:p(text)
p('Автор Қалдарбек Берік Мұратұлы\nКүні 2026 жылғы 19 қараша')
OUT.parent.mkdir(parents=True,exist_ok=True);d.save(OUT);print(OUT)



