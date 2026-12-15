"""Build the Russian sergPlayer user guide PDF."""
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas
from reportlab.platypus import (
    BaseDocTemplate, Flowable, Frame, PageBreak, PageTemplate, Paragraph,
    Preformatted, Spacer, Table, TableStyle,
)
from pikepdf import Pdf

ROOT = Path(__file__).resolve().parent.parent
SHOTS = ROOT / "docs" / "screenshots" / "guide"
OUT = ROOT / "docs" / "sergPlayer_rukovodstvo_v4.6.1.pdf"
COVER = ROOT / "docs" / "_guide_cover.pdf"
BODY = ROOT / "docs" / "_guide_body.pdf"

FONTS = Path("C:/Windows/Fonts")
pdfmetrics.registerFont(TTFont("AppSans", str(FONTS / "segoeui.ttf")))
pdfmetrics.registerFont(TTFont("AppSans-Bold", str(FONTS / "segoeuib.ttf")))
pdfmetrics.registerFont(TTFont("AppMono", str(FONTS / "consola.ttf")))
pdfmetrics.registerFontFamily("AppSans", normal="AppSans", bold="AppSans-Bold")

ACCENT = colors.HexColor("#24738e")
ACCENT_SOFT = colors.HexColor("#d7e8ee")
TEXT = colors.HexColor("#1b1d1e")
MUTED = colors.HexColor("#687178")
BG = colors.HexColor("#f3f4f5")
SURFACE = colors.HexColor("#e4ecef")
LINE = colors.HexColor("#cdd6db")
WHITE = colors.white
W, H = A4
M = 17 * mm

body = ParagraphStyle("body", fontName="AppSans", fontSize=9.7, leading=14.2, textColor=TEXT, spaceAfter=5)
small = ParagraphStyle("small", parent=body, fontSize=8.2, leading=11.4, textColor=MUTED)
caption = ParagraphStyle("caption", fontName="AppSans", fontSize=8.2, leading=10.5, textColor=MUTED, alignment=TA_CENTER)
kicker = ParagraphStyle("kicker", fontName="AppSans-Bold", fontSize=7.5, leading=9, textColor=ACCENT, spaceAfter=4)
h1 = ParagraphStyle("h1", fontName="AppSans-Bold", fontSize=20, leading=24, textColor=TEXT, spaceAfter=5)
h2 = ParagraphStyle("h2", fontName="AppSans-Bold", fontSize=12.2, leading=16, textColor=TEXT, spaceBefore=9, spaceAfter=3)
bullet = ParagraphStyle("bullet", parent=body, leftIndent=11, bulletIndent=2, spaceAfter=3)
cover_title = ParagraphStyle("cover_title", fontName="AppSans-Bold", fontSize=34, leading=38, textColor=TEXT)
cover_sub = ParagraphStyle("cover_sub", fontName="AppSans", fontSize=15, leading=21, textColor=ACCENT)
cover_body = ParagraphStyle("cover_body", fontName="AppSans", fontSize=10.5, leading=16, textColor=TEXT)
cover_kick = ParagraphStyle("cover_kick", fontName="AppSans-Bold", fontSize=8, leading=10, textColor=ACCENT)
cell = ParagraphStyle("cell", fontName="AppSans", fontSize=8.4, leading=11.2, textColor=TEXT)
mono = ParagraphStyle("mono", fontName="AppMono", fontSize=7.1, leading=8.8, textColor=TEXT)
cell_b = ParagraphStyle("cell_b", parent=cell, fontName="AppSans-Bold")
head_cell = ParagraphStyle("head_cell", parent=cell, fontName="AppSans-Bold", textColor=WHITE)


def P(text, style=body):
    return Paragraph(text, style)


def bullets(items):
    return [Paragraph(item, bullet, bulletText="•") for item in items]


class Shot(Flowable):
    """Screenshot with an optional caption and a thin print-friendly border."""

    def __init__(self, filename, width=174 * mm, note=""):
        super().__init__()
        self.img = ImageReader(str(filename))
        self.width = width
        iw, ih = self.img.getSize()
        self.img_h = width * ih / iw
        self.note = note
        self.note_h = 15 if note else 0
        self.height = self.img_h + self.note_h
        self.hAlign = "CENTER"

    def wrap(self, aw, ah):
        return self.width, self.height

    def draw(self):
        c = self.canv
        c.saveState()
        c.setFillColor(colors.Color(0, 0, 0, alpha=0.05))
        c.roundRect(1.2 * mm, self.note_h - 1.2 * mm, self.width, self.img_h, 3 * mm, fill=1, stroke=0)
        c.setFillAlpha(1)
        c.drawImage(self.img, 0, self.note_h, width=self.width, height=self.img_h, preserveAspectRatio=True)
        c.setStrokeColor(LINE)
        c.setLineWidth(0.6)
        c.rect(0, self.note_h, self.width, self.img_h, fill=0, stroke=1)
        if self.note:
            c.setFont("AppSans", 8.2)
            c.setFillColor(MUTED)
            c.drawCentredString(self.width / 2, 1.5, self.note)
        c.restoreState()


def cover():
    c = canvas.Canvas(str(COVER), pagesize=A4)
    c.setFillColor(BG)
    c.rect(0, 0, W, H, fill=1, stroke=0)
    c.setFillColor(ACCENT)
    c.rect(0, H - 8 * mm, W, 2.2 * mm, fill=1, stroke=0)
    c.setFillColor(ACCENT_SOFT)
    c.circle(W - 28 * mm, H - 22 * mm, 35 * mm, fill=1, stroke=0)

    x, y = 20 * mm, H - 24 * mm
    c.drawImage(str(ROOT / "app" / "public" / "app-icon-film-xl.jpg"), x, y - 16 * mm, 17 * mm, 17 * mm, mask="auto")
    c.setFillColor(TEXT)
    c.setFont("AppSans-Bold", 13)
    c.drawString(x + 21 * mm, y - 4 * mm, "sergPlayer")
    c.setFillColor(ACCENT)
    c.setFont("AppSans-Bold", 7.5)
    c.drawString(x + 21 * mm, y - 9 * mm, "BETA · SMART TV")

    k = P("РУКОВОДСТВО ПОЛЬЗОВАТЕЛЯ · ВЕРСИЯ 4.6.1", cover_kick)
    k.wrapOn(c, 140 * mm, 10 * mm)
    k.drawOn(c, 20 * mm, H - 55 * mm)
    t = P("sergPlayer", cover_title)
    t.wrapOn(c, 160 * mm, 30 * mm)
    t.drawOn(c, 20 * mm, H - 78 * mm)
    s = P("IPTV и медиапортал для Smart TV", cover_sub)
    s.wrapOn(c, 160 * mm, 16 * mm)
    s.drawOn(c, 20 * mm, H - 91 * mm)
    intro = P(
        "Одно приложение для телевидения, каталогов фильмов и сериалов, программы передач, "
        "поиска и торрентов. Торренты проигрывает встроенный локальный движок — внешний сервер "
        "не нужен. Каталоги и парсеры подключаются модулями; добавление и правка плейлистов, "
        "установка файлов доступны с телефона по QR-коду.", cover_body
    )
    intro.wrapOn(c, 148 * mm, 40 * mm)
    intro.drawOn(c, 20 * mm, H - 121 * mm)

    chips = ["IPTV и EPG", "FXML / JSON", "Поиск", "Lift", "rutor.info", "Торренты локально", "Модули", "Пульт", "Телефон"]
    cx, cy = 20 * mm, H - 151 * mm
    c.setFont("AppSans-Bold", 8.3)
    for label in chips:
        tw = c.stringWidth(label, "AppSans-Bold", 8.3)
        ww = tw + 9 * mm
        if cx + ww > W - 20 * mm:
            cx = 20 * mm
            cy -= 9 * mm
        c.setFillColor(ACCENT_SOFT)
        c.roundRect(cx, cy, ww, 7 * mm, 3.5 * mm, fill=1, stroke=0)
        c.setFillColor(ACCENT)
        c.drawString(cx + 4.5 * mm, cy + 2.4 * mm, label)
        cx += ww + 2.5 * mm

    img = ImageReader(str(SHOTS / "home.jpg"))
    iw, ih = img.getSize()
    shot_w = W - 40 * mm
    shot_h = shot_w * ih / iw
    sy = 24 * mm
    c.setFillColor(colors.Color(0, 0, 0, alpha=0.07))
    c.roundRect(20 * mm + 1.5 * mm, sy - 1.5 * mm, shot_w, shot_h, 3 * mm, fill=1, stroke=0)
    c.setFillAlpha(1)
    c.drawImage(img, 20 * mm, sy, width=shot_w, height=shot_h, preserveAspectRatio=True)
    c.setStrokeColor(LINE)
    c.setLineWidth(0.7)
    c.rect(20 * mm, sy, shot_w, shot_h, fill=0, stroke=1)
    c.setFillColor(MUTED)
    c.setFont("AppSans", 8)
    c.drawString(20 * mm, 14 * mm, "webOS 22+ · 1920×1080 · пульт и аэромышь")
    c.drawRightString(W - 20 * mm, 14 * mm, "2026 · sergPlayer")
    c.showPage()
    c.save()


def header_footer(c, doc):
    c.saveState()
    c.setStrokeColor(LINE)
    c.setLineWidth(0.5)
    c.line(M, H - 15 * mm, W - M, H - 15 * mm)
    c.setFont("AppSans", 7.5)
    c.setFillColor(MUTED)
    c.drawString(M, H - 12 * mm, "sergPlayer · руководство пользователя")
    c.drawRightString(W - M, H - 12 * mm, "Версия 4.6.1")
    c.setFont("AppSans", 8)
    c.drawCentredString(W / 2, 10 * mm, str(c.getPageNumber() + 1))
    c.restoreState()


def table(headers, rows, widths):
    data = [[P(x, head_cell) for x in headers]]
    for row in rows:
        data.append([P(row[0], cell_b), P(row[1], cell)])
    t = Table(data, colWidths=widths, repeatRows=1)
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), ACCENT),
        ("TEXTCOLOR", (0, 0), (-1, 0), WHITE),
        ("GRID", (0, 0), (-1, -1), 0.35, LINE),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [WHITE, SURFACE]),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
        ("RIGHTPADDING", (0, 0), (-1, -1), 6),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
    ]))
    return t


def note_box(title, items):
    text = "<b>" + title + "</b><br/>" + "<br/>".join("• " + item for item in items)
    t = Table([[P(text, small)]], colWidths=[W - 2 * M])
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), SURFACE),
        ("LINEBEFORE", (0, 0), (0, -1), 2.2, ACCENT),
        ("LEFTPADDING", (0, 0), (-1, -1), 9),
        ("RIGHTPADDING", (0, 0), (-1, -1), 9),
        ("TOPPADDING", (0, 0), (-1, -1), 7),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
    ]))
    return t


def build_body():
    doc = BaseDocTemplate(
        str(BODY), pagesize=A4, leftMargin=M, rightMargin=M, topMargin=22 * mm, bottomMargin=17 * mm,
        title="sergPlayer — руководство пользователя", author="sergPlayer",
        subject="Инструкция по работе с приложением для Smart TV",
    )
    doc.addPageTemplates([PageTemplate(id="body", frames=[Frame(M, 17 * mm, W - 2 * M, H - 39 * mm)], onPage=header_footer)])
    story = []

    def section(label, title):
        story.append(P(label, kicker))
        story.append(P(title, h1))
        story.append(Spacer(1, 2 * mm))

    section("НАЗНАЧЕНИЕ", "Что это и для чего")
    story.append(P(
        "sergPlayer — клиент для Smart TV, который собирает в одном интерфейсе IPTV-плейлисты, "
        "каталоги фильмов и сериалов, программу передач, поиск и торренты. Ядро модульное: "
        "каталоги и парсеры подключаются модулями — в full-пакете они уже встроены, а новые "
        "можно ставить с телефона или по URL. Управление рассчитано на обычный пульт: крупные "
        "строки, понятный фокус и минимум лишних переходов. Аэромышь поддерживается, но не "
        "обязательна."
    ))
    story.append(P("Основные возможности", h2))
    story.extend(bullets([
        "<b>Плейлисты:</b> M3U/M3U8, Xtream Codes, FXML/XML и JSON.",
        "<b>Каталоги:</b> Lift, rutor.info, Filmix, Seasonvar, открытые плейлисты Dimonovich.",
        "<b>Торренты:</b> встроенный локальный движок без внешнего сервера; TorrServe — опционально.",
        "<b>Модули:</b> движки, парсеры, плагины и скины; установка по URL или файлом с телефона.",
        "<b>Каталог:</b> список или плитка, папки групп, описание, автоподгрузка страниц.",
        "<b>EPG:</b> «сейчас идёт» и «далее» в списке и плеере, гид из url-tvg плейлиста.",
        "<b>Поиск:</b> по загруженным каналам и каталогам, а также внутри поисковых систем порталов.",
        "<b>Плеер:</b> HLS, пауза, перемотка, качество, аудио, субтитры, продолжение просмотра.",
        "<b>Телефон:</b> плейлисты, модули, резервная копия и установка файлов по QR-коду.",
        "<b>Пульт:</b> стрелки, ОК, Back, Menu, цветные клавиши, CH±.",
    ]))
    story.append(Spacer(1, 2 * mm))
    story.append(Shot(SHOTS / "home.jpg", 174 * mm, "Главный экран: телевидение, каталоги, торренты и настройки"))
    story.append(PageBreak())

    section("УСТАНОВКА", "Один пакет и первый запуск")
    story.append(P(
        "sergPlayer распространяется одним файлом — <b>com.serg4.player_4.6.1_full_all.ipk</b>. "
        "Внутри приложение, телефонный сервис и все модули; демо-плейлиста нет. При первом "
        "запуске приложение само ставит встроенные движки, парсеры, торренты и плагины — "
        "сначала зависимости. В LG Content Store приложения нет: установка идёт в режиме "
        "разработчика."
    ))
    story.append(Spacer(1, 2 * mm))
    story.append(P("Шаги установки", h2))
    story.extend(bullets([
        "<b>1. Аккаунт разработчика LG.</b> Войдите или зарегистрируйтесь на "
        "webostv.developer.lge.com и подтвердите адрес почты.",
        "<b>2. Developer Mode на ТВ.</b> Установите приложение Developer Mode из LG Content "
        "Store, запустите и войдите тем же аккаунтом. Включите Dev Mode Status — телевизор "
        "перезагрузится. Снова откройте Developer Mode и включите Key Server.",
        "<b>3. webOS Dev Manager.</b> Установите его с "
        "github.com/webosbrew/dev-manager-desktop/releases/latest и добавьте телевизор по "
        "IP-адресу. Passphrase, если спросит, — код из приложения Developer Mode на ТВ. "
        "Вместо Dev Manager подойдёт webOS CLI: ares-install -d &lt;device&gt; "
        "com.serg4.player_4.6.1_full_all.ipk.",
        "<b>4. Установка.</b> В Dev Manager откройте список приложений ТВ и установите "
        "com.serg4.player_4.6.1_full_all.ipk — sergPlayer появится в списке приложений. "
        "Установка поверх существующей версии сохраняет источники, настройки и модули.",
        "<b>5. Модули.</b> При первом запуске пакет сам ставит встроенные движки, парсеры, "
        "торренты и плагины, сначала зависимости. Позже модули можно добавить или обновить "
        "через «Модули» → «С телефона» либо «Установить по URL»; движки ставьте первыми. "
        "Сам .ipk со страницы телефона не устанавливается.",
    ]))
    story.append(Spacer(1, 3 * mm))
    story.append(note_box("Срок сессии разработчика", [
        "Сессия длится до 1000 часов (около 41 дня). Когда она истекает, ТВ удаляет установленные вручную приложения, включая sergPlayer.",
        "Периодически открывайте Developer Mode и нажимайте EXTEND, чтобы запустить таймер заново; если срок уже истёк, включите режим разработчика снова и переустановите ipk.",
        "Один аккаунт разработчика работает только с одним телевизором.",
    ]))
    story.append(Spacer(1, 3 * mm))
    story.append(note_box("Если установка не идёт", [
        "Ошибка Unknown method \"install\" for category \"/dev\" в Dev Manager означает, что Developer Mode выключен или истёк: включите его и повторите.",
        "Если установка зависает, откройте Developer Mode на ТВ и держите его на экране, затем запустите установку ipk с компьютера снова.",
        "Файл .ipk не принимает страница телефона: она ставит плейлисты, модули и резервные копии.",
    ]))
    story.append(PageBreak())

    section("СТАРТ", "Первый запуск и источники")
    story.append(P(
        "При первом запуске приложение открывает экран «Источники». Добавьте плейлист кнопкой "
        "«Добавить источник» или через телефон. Один плейлист можно отметить звездой "
        "«Сделать по умолчанию»: тогда именно он будет открываться при следующем запуске. "
        "Если плейлист по умолчанию не выбран или удалён, приложение снова откроет «Источники». "
        "Установленные парсеры с автоисточником (Lift, rutor.info, Filmix, Seasonvar, "
        "бесплатное ТВ) добавляют свой источник сами."
    ))
    story.append(Spacer(1, 2 * mm))
    story.append(Shot(SHOTS / "sources.jpg", 120 * mm, "Источники: стартовый экран и кнопки добавления"))
    story.append(Spacer(1, 2 * mm))
    story.append(Shot(SHOTS / "add-source.jpg", 84 * mm, "Новый источник: тип, название, адрес, EPG и обложка"))
    story.append(Spacer(1, 3 * mm))
    story.append(P(
        "На карточке доступны «Изменить», «Удалить» и «Сделать по умолчанию». Все кнопки доступны "
        "пультом: дойдите до них стрелками и нажмите ОК. Красная клавиша удаляет выбранный источник, "
        "зелёная — обновляет. Переключатель в шапке меняет плитку на список и запоминает выбор."
    ))
    story.append(Spacer(1, 3 * mm))
    story.append(note_box("Порядок действий", [
        "Добавьте плейлист: вручную, из файла или с телефона.",
        "Проверьте источники, созданные парсерами автоматически.",
        "Дождитесь статуса загрузки и проверьте количество элементов.",
        "Отметьте основной плейлист звездой «Сделать по умолчанию».",
        "Перезапустите приложение: откроется выбранный каталог или «Источники».",
    ]))
    story.append(PageBreak())

    section("ТЕЛЕФОН", "Добавление и установка файлов")
    story.append(P(
        "Нажмите «С телефона» на экране «Источники» или «Модули». Телевизор поднимет локальный "
        "HTTP-сервер и покажет QR-код. Отсканируйте его камерой телефона. Телефон и телевизор "
        "должны быть в одной домашней Wi-Fi сети. На странице есть вкладки «Плейлисты», "
        "«Модули» и «Резервная копия»."
    ))
    story.append(Spacer(1, 2 * mm))
    story.append(Shot(SHOTS / "phone-page.jpg", 88 * mm, "Страница с телефона: плейлисты, модули и резервная копия"))
    story.append(PageBreak())
    story.append(P("Установка файлов", h2))
    story.append(P(
        "Во вкладке «Плейлисты» есть универсальное поле <b>«Установить файл»</b>. Оно само "
        "определяет тип по содержимому файла — выбирать тип вручную не нужно. Принимаются "
        "плейлисты, модули и скины, комплекты «модуль + плейлист», резервные копии и пакеты .ipk."
    ))
    story.append(Spacer(1, 2 * mm))
    story.append(table(
        ["Файл", "Что происходит"],
        [
            ("Плейлист: .m3u, .m3u8, .txt, .xml, .fxml, .json или zip с таким файлом", "Файл загружается на телевизор и добавляется источником; zip распаковывает телевизор."),
            ("Zip с manifest.json", "Модуль или скин: ставится через канал модулей, как при установке по URL."),
            ("Zip с manifest.json и файлом плейлиста", "Комплект: модуль устанавливается, плейлист добавляется источником."),
            ("Zip с backup.json", "Резервная копия: восстанавливается в приложении после подтверждения на ТВ."),
            ("Файл .ipk", "Не устанавливается со страницы: показано сообщение про LG Content Store или ares-install."),
        ], [62 * mm, 112 * mm],
    ))
    story.append(Spacer(1, 3 * mm))
    story.append(P(
        "Пустое поле «Название» заполняется именем из содержимого плейлиста: строка "
        "#PLAYLIST:&lt;имя&gt; в M3U, тег &lt;playlist_name&gt; в XML/FXML или поле playlist_name "
        "в JSON. Введённое вручную имя важнее. Для zip остаётся имя файла. Модульный zip, попавший "
        "в парсер плейлистов (например, по URL), даёт понятную ошибку: в архиве нет файла "
        "плейлиста, установите его через «Модули». Сервер работает только пока диалог на "
        "телевизоре открыт; некоторые прошивки TV запрещают входящие подключения к локальному "
        "порту — тогда страница с телефона не откроется.", small
    ))
    story.append(Spacer(1, 3 * mm))
    story.append(note_box("Порядок действий", [
        "Откройте «Источники» или «Модули» и нажмите «С телефона».",
        "Отсканируйте QR-код камерой телефона.",
        "Выберите файл в поле «Установить файл» или вставьте ссылку на плейлист.",
        "Вернитесь к ТВ и закройте диалог после появления источника или модуля.",
        "Резервная копия: вкладка «Резервная копия» — скачать архив или загрузить его на ТВ.",
    ]))
    story.append(PageBreak())

    section("МОДУЛИ И ПАРСЕРЫ", "Каталоги, движки и комплект")
    story.append(P(
        "Каталоги сайтов в sergPlayer 4 — это модули. В разделе «Модули» они сгруппированы по видам: "
        "«Движки», «Парсеры», «Плагины», «Скины». Модуль — zip с manifest.json и main.js (или с "
        "декларативными данными), устанавливается по URL или с телефона. Установленный модуль можно "
        "выключить и снова включить без удаления; уже установленная версия при обновлении не "
        "перезаписывается автоматически."
    ))
    story.append(Spacer(1, 2 * mm))
    story.append(table(
        ["Модуль · id · версия", "Что делает"],
        [
            ("Page-движок · sp.engine.page · 1.0.0", "Машинерия каталогов сайтов; на нём работают парсеры Lift, rutor, Filmix, Seasonvar и бесплатного ТВ."),
            ("JSON-API движок · sp.engine.jsonapi · 1.0.0", "Каталоги сайтов с JSON-API по декларативному конфигу, без написания кода."),
            ("Lift · sp.parser.liftw · 1.0.2", "Каталог liftw.ws: фильмы, сериалы, мультфильмы, ТВ-шоу, аниме; сезоны и HLS-потоки."),
            ("rutor.info · sp.parser.rutor · 1.0.14", "Раздачи rutor.info по видеокатегориям: описание, постер, размер, сиды/пиры, magnet."),
            ("Filmix · sp.parser.filmix · 1.3.9", "Каталог Filmix: популярное, новинки и поиск через открытый app-API сайта."),
            ("Seasonvar · sp.parser.seasonvar · 1.0.1", "Сериалы Seasonvar: свежие раздачи, поиск, сезоны и серии с прямыми потоками."),
            ("Бесплатное ТВ · sp.parser.freetv · 1.2.4", "Открытые M3U-плейлисты Dimonovich/TV: разделы по группам и HLS-потоки."),
            ("Torrent (локально) · sp.torrent.local · 2.26.6", "Самодостаточный torrent-движок внутри приложения: magnet и .torrent без внешнего сервера."),
            ("TorrServe · sp.torrserve · 1.0.0", "Опциональное внешнее подключение к TorrServer: нужен только адрес TORRSERVE_IP."),
            ("Защита (PIN) · sp.parental · 1.0.0", "Вход в приложение по PIN-коду; PIN хранится в виде хеша SHA-256."),
            ("Вход ТВ (EIM) · sp.eim · 1.0.0", "Регистрация sergPlayer в селекторе входов webOS."),
        ], [70 * mm, 104 * mm],
    ))
    story.append(Spacer(1, 2 * mm))
    story.append(Shot(SHOTS / "modules.jpg", 174 * mm, "Модули: движки, установка по URL и с телефона"))
    story.append(Spacer(1, 2 * mm))
    story.append(P(
        "Источники для парсеров создаются сами: при установке, включении или восстановлении из "
        "резервной копии инсталлятор добавляет источник с URL из манифеста, если такого ещё нет. "
        "Так работают Filmix, Seasonvar, бесплатное ТВ, Lift и rutor.info. "
        "Отключение модуля источник не удаляет."
    ))
    story.append(Spacer(1, 2 * mm))
    story.append(P(
        "Готовый комплект для телефона — sergplayer-parsers-kit-2026-12-06.zip. Внутри архивы "
        "идут в порядке: движки, парсеры, торренты, плагины; README.txt внутри повторяет список. "
        "Ставьте движки первыми: page-парсеры требуют sp.engine.page, JSON-API — sp.engine.jsonapi. "
        "В full-ipk этот комплект не нужен — модули уже встроены и ставятся при первом запуске."
    ))
    story.append(Spacer(1, 2 * mm))
    lift_views = Table(
        [[
            Shot(SHOTS / "liftw-films.jpg", 84 * mm, "Список: постер в описании и сортировка"),
            Shot(SHOTS / "liftw-grid.jpg", 84 * mm, "Плитка 33%: описание скрыто, постер на всю ширину"),
        ]],
        colWidths=[86 * mm, 86 * mm],
    )
    lift_views.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 0),
        ("RIGHTPADDING", (0, 0), (-1, -1), 4 * mm),
        ("TOPPADDING", (0, 0), (-1, -1), 0),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 0),
    ]))
    story.append(lift_views)
    story.append(Spacer(1, 2 * mm))
    story.append(P(
        "В шапке раздела Lift есть сортировка сайта: «По популярности», «По дате выхода», "
        "«По КиноПоиск», «По IMDb». В плеере Lift доступны качество HLS и озвучки "
        "(студии и языки); для этого поток на ТВ идёт через hls.js. В плиточном режиме "
        "описание скрывается, а постеры занимают ширину плитки и сохраняют пропорции. "
        "Размер плитки по умолчанию — 33% от прежней ширины; A−/A+ меняют его в диапазоне 25–150%."
    ))
    story.append(Spacer(1, 1.5 * mm))
    story.append(P(
        "rutor.info открывается только видеокатегориями: «Зарубежные фильмы», «Наши фильмы», "
        "«Зарубежные сериалы», «Наши сериалы», «Телевизор», «Мультипликация», «Аниме». В категории "
        "работают поиск и подгрузка страниц, а карточка раздачи показывает описание, постер, "
        "размер, сиды/пиры и magnet-ссылку. Выбранный файл играет локальный torrent-движок; "
        "TorrServe нужен только если локальный не установлен. rutor не отдаёт CORS-заголовки, "
        "поэтому на телевизоре страницы забирает локальный прокси внутри сервиса приложения — "
        "отдельный сервер не нужен."
    ))
    story.append(Spacer(1, 2 * mm))
    story.append(Shot(SHOTS / "rutor-live-list.jpg", 120 * mm, "rutor.info: категория, размер, сиды/пиры и описание раздачи"))
    story.append(Spacer(1, 1.5 * mm))
    story.append(P(
        "Парсеры не загружают произвольный JavaScript с сайтов: это модули внутри сборки. "
        "Так телевизор не выполняет чужой код и не отдаёт сторонним сайтам MAC и User-Agent. "
        "Новый сайт добавляется одним модулем и регистрацией в общем реестре."
    ))
    story.append(Spacer(1, 3 * mm))
    story.append(note_box("Как добавить свой парсер", [
        "Изучите запросы сайта в DevTools: каталог, карточка, ссылка на поток.",
        "Создайте модуль: node modules/new.mjs parser sp.parser.mysite.",
        "В манифесте укажите engine: page и requires: [sp.engine.page]; реализуйте match, loadRoot и loadPage в main.js.",
        "Соберите архив: node modules/build.mjs sp.parser.mysite, затем установите его через «Модули».",
        "Подробная инструкция с примерами: docs/PARSERS.md и docs/MODULES.md.",
    ]))
    story.append(PageBreak())

    section("ТОРРЕНТЫ", "Локальный движок и TorrServe")
    story.append(P(
        "В версии 4 основной способ просмотра торрентов — <b>локальный движок</b> sp.torrent.local "
        "версии 2.26.6. Он работает внутри приложения: телефонный сервис телевизора даёт ему "
        "generic Node-хост, поэтому отдельный TorrServer или второй пакет не нужен. Движок "
        "запускается вместе с сервисом, повторно загружается после его перезапуска и держит "
        "keepalive, пока активен."
    ))
    story.append(Spacer(1, 2 * mm))
    story.append(P(
        "Откройте раздачу rutor, выберите файл и нажмите ОК. Пока готовятся метаданные, "
        "плеер показывает карточку буферизации: процент, скорость, пиров и сидеров. Размер кэша "
        "виден в индикаторе поверх плеера («Кэш N/512 МБ»). Параметры локального движка — "
        "«Настройки → Torrent (локально)»: включение, порт, приоритет над TorrServe и статус "
        "движка. Если статус не ready, там же доступна «Диагностика движка»."
    ))
    story.append(Spacer(1, 2 * mm))
    story.append(Shot(SHOTS / "rutor-live-detail.jpg", 130 * mm, "Плеер: инфо-панель фильма, открытого из раздачи"))
    story.append(Spacer(1, 2 * mm))
    story.append(P(
        "TorrServe — <b>опциональное внешнее подключение</b>. Модуль sp.torrserve перехватывает "
        "magnet и .torrent только тогда, когда локальный движок не установлен или недоступен, "
        "и требует адрес TORRSERVE_IP. Если установлены оба модуля, локальный выигрывает при "
        "включённой настройке «Предпочитать локальный движок»; чтобы гарантировать порядок, "
        "поставьте sp.torrent.local первым или отключите TorrServe."
    ))
    story.append(Spacer(1, 3 * mm))
    story.append(note_box("Что важно знать", [
        "Внешний сервер не нужен: движок исполняется в телефонном сервисе на телевизоре.",
        "Кэш на диске — скользящее окно около 160 МБ; при недоступности диска — до 96 МБ в памяти.",
        "Перемотка назад работает в пределах кэш-окна: за его границей опорные кадры уже вытеснены.",
        "Скорость выдачи ограничена примерно 8 МБ/с (64 Мбит/с): на очень высоком битрейте возможны паузы.",
        "Одновременно активны до 5 торрентов; простаивающий клиент закрывается через 10 минут.",
    ]))
    story.append(PageBreak())

    section("FXML", "Свои кнопки и сезоны")
    story.append(P(
        "В FXML-плейлист можно добавить необязательный блок catalog_options — "
        "sergPlayer покажет его как кнопки в верхней панели. Это работает для "
        "сортировки, поиска, выбора сезона и любых других параметров. Другие "
        "плееры неизвестный блок игнорируют, поэтому обычный список каналов "
        "продолжает работать."
    ))
    story.append(Spacer(1, 2 * mm))
    fxml_code = """<catalog_options>
  <option type="sort" title="Сортировка" param="sort">
    <value key="popular">По популярности</value>
    <value key="new">По дате</value>
  </option>
  <option type="search" title="Поиск" param="q" />
  <option type="season" title="Сезон" param="season">
    <value key="1">1 сезон</value>
    <value key="2">2 сезон</value>
  </option>
</catalog_options>"""
    code_box = Table([[Preformatted(fxml_code, mono)]], colWidths=[W - 2 * M])
    code_box.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), SURFACE),
        ("BOX", (0, 0), (-1, -1), 0.5, LINE),
        ("LEFTPADDING", (0, 0), (-1, -1), 9),
        ("RIGHTPADDING", (0, 0), (-1, -1), 9),
        ("TOPPADDING", (0, 0), (-1, -1), 7),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
    ]))
    story.append(code_box)
    story.append(Spacer(1, 3 * mm))
    story.append(P(
        "При выборе кнопки приложение перезапрашивает ту же страницу с параметром "
        "в URL: например, list.fxml?season=2&sort=new&q=matrix. Сервер возвращает "
        "уже отфильтрованный FXML. Значение текущего параметра читается из URL."
    ))
    story.append(Spacer(1, 2 * mm))
    story.append(Shot(SHOTS / "fxml-options.jpg", 120 * mm, "FXML: сортировка, поиск и сезон в верхней панели"))
    story.append(Spacer(1, 2 * mm))
    story.append(P(
        "Так же работают и встроенные парсеры: у Lift сортировка, поиск и сезон выводятся "
        "в верхнюю панель, а качество и озвучка — в плеере. Вложенные страницы и сезоны "
        "открываются так же, как в FXML-каталоге."
    ))
    story.append(Spacer(1, 2 * mm))
    story.append(note_box("Совместимость", [
        "catalog_options необязателен: без него всё работает как раньше.",
        "Не меняйте старые теги channel/item/stream_url и не добавляйте обязательные поля.",
        "Блок должен лежать на верхнем уровне, вне channel.",
        "next_page_url должен сохранять текущие query-параметры.",
        "Полная инструкция и пример серверной логики: docs/FXML_OPTIONS.md.",
    ]))
    story.append(PageBreak())

    section("КАТАЛОГ", "Список, описание и папки")
    story.append(P(
        "Все источники — M3U, Xtream, каталоги парсеров и торрент-раздачи — открываются в каталоге. "
        "Слева находится список, справа описание выбранного элемента. Если хотя бы у одного элемента "
        "каталога есть описание, панель остаётся на месте при переходе по строкам: интерфейс не "
        "перестраивается."
    ))
    story.append(Spacer(1, 2 * mm))
    story.append(Shot(SHOTS / "catalog-split.jpg", 174 * mm, "Каталог 50/50: список, описание и блок «Сейчас / Далее»"))
    story.append(Spacer(1, 2 * mm))
    story.append(P(
        "Если описаний нет, каталог занимает всю ширину. Для больших списков показываются первые "
        "300 строк и кнопка «Показать ещё». Поиск по каталогу и раскладка плиткой — в шапке. "
        "В плитке панель описания скрывается, а постеры занимают всю ширину плитки и сохраняют "
        "пропорции; высота плитки растёт по картинке. По умолчанию плитка втрое уже прежней "
        "(33%), кнопки A−/A+ над сеткой меняют её ширину от 25% до 150% и запоминают значение. "
        "Рядом — A−/A+ шрифта каталога (75–175%): он меняет подписи плиток и строки списка, "
        "включая передачи EPG. В самом верху шапки показывается кликабельный путь "
        "«плейлист › категория › подкатегория»: клик мышью возвращает на нужный уровень. "
        "Кнопки A−/A+ шрифта описания находятся над панелью описания и не перекрывают текст."
    ))
    story.append(Spacer(1, 2 * mm))
    story.append(P("Страница раздачи", h2))
    story.append(P(
        "Поведение зависит от числа файлов и режима каталога. В «Плитке» при одном файле остаётся "
        "страница-прокладка с постером, описанием и кнопкой «Смотреть» — воспроизведение начинается "
        "по ОК, а не автоматически. Если файлов несколько, на той же странице показывается список "
        "файлов. В «Списке» при одном файле описание уже видно в панели каталога, поэтому выбор "
        "строки сразу запускает воспроизведение, а прокладка в истории не остаётся. При нескольких "
        "файлах «Список» ведёт себя как «Плитка»: открывается страница со списком файлов."
    ))
    story.append(Spacer(1, 3 * mm))
    story.append(note_box("Что важно", [
        "Описание берётся из HTML источника и санитизируется перед показом.",
        "Панель 50/50 фиксируется по всему каталогу, а не по текущей строке.",
        "Кнопки A−/A+ шрифта описания стоят над панелью; их показ отключается в настройках.",
    ]))
    story.append(PageBreak())

    section("ПАПКИ", "Группы каналов как папки")
    story.append(P(
        "Если в M3U есть группы, корень каталога показывает папки. Каналы без группы собираются в папку "
        "«Корневые». Если групп нет, каналы сразу открываются обычным списком. Кнопка «Папки» и Back "
        "возвращают к списку папок."
    ))
    story.append(Spacer(1, 2 * mm))
    boxes = Table(
        [[Shot(SHOTS / "catalog-folders.jpg", 84 * mm, "Папки групп"), Shot(SHOTS / "catalog-channels.jpg", 84 * mm, "Каналы внутри папки")]],
        colWidths=[86 * mm, 86 * mm],
    )
    boxes.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (-1, -1), 0),
        ("RIGHTPADDING", (0, 0), (-1, -1), 0), ("TOPPADDING", (0, 0), (-1, -1), 0),
    ]))
    story.append(boxes)
    story.append(Spacer(1, 2 * mm))
    story.append(P(
        "EPG подключается из адреса url-tvg плейлиста. Для больших каталогов гид стартует после входа "
        "в папку, чтобы не задерживать открытие списка."
    ))
    story.append(Spacer(1, 3 * mm))
    story.append(table(
        ["Ситуация в плейлисте", "Что показывает каталог"],
        [
            ("Несколько групп", "Список папок; внутри папки — только её каналы."),
            ("Есть группы и каналы без группы", "Папки групп плюс отдельная папка «Корневые»."),
            ("Одна группа, все каналы в ней", "Обычный список без лишней папки."),
            ("Групп нет", "Обычный список каналов."),
        ], [58 * mm, 116 * mm],
    ))
    story.append(PageBreak())

    section("ПОИСК", "Каналы и поисковые системы порталов")
    story.append(P(
        "Поиск сначала показывает локальные совпадения по каналам и каталогам. Затем в фоне проверяются "
        "поисковые системы порталов: элементы search_on ищутся не только в корне, но и на вложенных "
        "страницах. Результаты провайдера добавляются к локальным с пометкой источника и каталога."
    ))
    story.append(Spacer(1, 2 * mm))
    story.append(Shot(SHOTS / "search.jpg", 174 * mm, "Поиск: локальные результаты и совпадения из поисковых систем"))
    story.append(Spacer(1, 2 * mm))
    story.append(P(
        "Если провайдер не отвечает, поиск не зависает: локальные результаты уже видны, а медленный "
        "провайдер отключается по таймауту. Если поисковой системы в плейлисте нет, поиск работает "
        "только по загруженным элементам."
    ))
    story.append(Spacer(1, 3 * mm))
    story.append(note_box("Как проходит поиск", [
        "Сначала ищутся локальные каналы и элементы каталогов.",
        "Затем проверяются search_on-провайдеры и вложенные страницы.",
        "Локальные результаты видны сразу, провайдеры добавляются по мере ответа.",
        "Каждый провайдер ограничен таймаутом 6 секунд.",
    ]))
    story.append(PageBreak())

    section("ПЛЕЕР", "Просмотр и управление")
    story.append(P(
        "Выберите канал или фильм в каталоге и нажмите ОК. В плеере показываются название, источник, "
        "разрешение и кодеки. Во время просмотра доступны пауза, перемотка, качество, аудиодорожка, "
        "субтитры, избранное и список каналов."
    ))
    story.append(Spacer(1, 2 * mm))
    story.append(Shot(SHOTS / "player.jpg", 174 * mm, "Плеер: прогресс, нижние кнопки и информация о потоке"))
    story.append(Spacer(1, 2 * mm))
    story.append(P(
        "Инфо-панель плеера показывает, как декодируется поток: «аппаратное» (HW), «программное (вероятно)» "
        "(SW) или «неизвестно». Рядом выводятся пропущенные кадры из общего числа, нагрузка CPU "
        "и температура CPU. Если при воспроизведении растёт число пропущенных кадров, высокая нагрузка "
        "или температура — попробуйте другой поток или качество: аппаратное декодирование обычно "
        "снижает нагрузку."
    ))
    story.append(Spacer(1, 2 * mm))
    story.append(P(
        "При торрент-воспроизведении вместо обычной информации показывается буферизация: "
        "процент, скорость, пиры и сидеры, а поверх кадра — индикатор кэша. Стрелки влево/вправо "
        "перематывают, несколько нажатий накапливаются. Вниз переводит фокус на нижние кнопки, "
        "вверх возвращает к прогрессу. Если фильм уже смотрели, появится предложение продолжить. "
        "CH± переключает каналы без перехода по кругу."
    ))
    story.append(Spacer(1, 3 * mm))
    story.append(note_box("Управление", [
        "←/→: перемотка; несколько нажатий складываются.",
        "После окончания фильма/серии автоматически запускается следующий ролик из очереди.",
        "↓: нижние кнопки, ↑: возврат к прогрессу.",
        "Menu: качество, аудио, субтитры, информация.",
        "Back: закрыть плеер и вернуться в каталог.",
    ]))
    story.append(PageBreak())

    section("НАСТРОЙКИ", "Что можно изменить")
    story.append(P(
        "В настройках собраны язык интерфейса, часовой пояс, клавиатура ввода, параметры плеера, "
        "масштаб, скин и акцент интерфейса, шрифт описания, EPG, сетевые данные, локальный торрент, "
        "TorrServe, резервная копия и очистка кэша."
    ))
    story.append(Spacer(1, 2 * mm))
    story.append(Shot(SHOTS / "settings.jpg", 174 * mm, "Настройки: категории и основные параметры"))
    story.append(Spacer(1, 2 * mm))
    story.append(P(
        "Пункт «Клавиатура ввода» в разделе «Интерфейс» переключает клавиатуру webOS (по умолчанию) "
        "и встроенную экранную клавиатуру приложения. Встроенная удобна, если системная клавиатура "
        "телевизора перекрывает поле или работает с задержкой. Пункт «Использовать в селекторе "
        "входов ТВ» регистрирует приложение через webOS EIM (модуль «Вход ТВ»). Для телефона "
        "отдельная настройка не нужна: адрес сервера и QR-код создаются автоматически."
    ))
    story.append(Spacer(1, 2 * mm))
    story.append(P(
        "Модули вынесены в отдельный раздел «Модули»: там установка по URL, с телефона, включение, "
        "выключение, удаление и настройки каждого модуля. Локальный торрент и TorrServe настраиваются "
        "в своих секциях, которые появляются после установки соответствующих модулей."
    ))
    story.append(Spacer(1, 3 * mm))
    story.append(table(
        ["Категория", "Что настраивается"],
        [
            ("Общие", "Язык, часовой пояс, EIM, стартовое поведение"),
            ("Воспроизведение", "Движок, качество, буфер, таймаут, VOD"),
            ("Интерфейс", "Масштаб, скин, акцент, шрифт описания, заставка, клавиатура ввода, анимации"),
            ("Источники и данные", "MAC/UA, прокси, Torrent (локально), TorrServe, EPG, кэш, резервная копия, подробный журнал"),
            ("О приложении", "Диагностика, обратная связь и лицензии"),
        ], [45 * mm, 129 * mm],
    ))
    story.append(PageBreak())

    section("СКИНЫ", "10 встроенных и свои")
    story.append(P(
        "В приложении десять готовых оформлений: sergPlayer Dark, OLED Black, "
        "Midnight Blue, Graphite Orange, Deep Forest, Ocean Teal, Wine Rose, "
        "Desert Sand, Neon Night и ForkPlayer. У каждого скина свой фоновый "
        "рисунок и затемнение, поэтому они различаются не только цветом акцента. "
        "ForkPlayer повторяет стиль "
        "старой версии: оригинальный синий фон, серифный шрифт Georgia, прозрачные блоки без рамок и "
        "красный прогресс; выбранный элемент подсвечивается целиком."
    ))
    story.append(Spacer(1, 2 * mm))
    story.append(Shot(SHOTS / "skin-gallery.jpg", 174 * mm, "Встроенные скины: у каждого свой фон, затемнение, шрифт и форма углов"))
    story.append(Spacer(1, 2 * mm))
    story.append(Shot(SHOTS / "skin-classic-home.jpg", 174 * mm, "Скин ForkPlayer: оригинальный синий фон, Georgia и прозрачные блоки без рамок"))
    story.append(Spacer(1, 2 * mm))
    story.append(Shot(SHOTS / "skin-picker.jpg", 118 * mm, "Выбор скина в настройках; здесь же подключается свой скин по URL"))
    story.append(Spacer(1, 2 * mm))
    story.append(P(
        "Свой скин — это JSON-файл с цветами, радиусом, шрифтом, типом фона и "
        "необязательной картинкой фона (backgroundImage) с затемнением (scrim). "
        "Он подключается по URL в «Настройках → Интерфейс → Скин», файлом с телефона "
        "или модулем-скином через «Модули». Код из файла не исполняется: можно менять "
        "только внешний вид."
    ))
    story.append(Spacer(1, 3 * mm))
    story.append(note_box("Что можно настроить", [
        "10 встроенных скинов со своими фонами; ForkPlayer — как старая aSergPlayer.",
        "Свой скин: цвета, accent, радиусы sharp/soft/round, шрифт sans/serif/mono.",
        "Фон: gradient, flat или backgroundImage + scrim; до 20 своих скинов.",
        "Схема и пример: docs/SKINS.md.",
    ]))
    story.append(PageBreak())

    section("ЗАСТАВКА", "Защита OLED")
    story.append(P(
        "Когда ничего не воспроизводится и пульт не используется, приложение включает чёрный "
        "скринсейвер. На экране остаются только приглушённые дата и время; каждую минуту они "
        "переезжают в другую зону, чтобы не оставить статичный след на OLED-панели."
    ))
    story.append(Spacer(1, 2 * mm))
    story.append(Shot(SHOTS / "screensaver.jpg", 174 * mm, "Чёрный экран с датой и временем; положение меняется раз в минуту"))
    story.append(Spacer(1, 2 * mm))
    story.append(P(
        "Любая кнопка пульта или движение мыши мгновенно возвращают интерфейс, причём это нажатие "
        "не переключает фокус и не открывает элементы. Во время воспроизведения, буферизации или "
        "загрузки потока заставка не включается."
    ))
    story.append(Spacer(1, 3 * mm))
    story.append(note_box("Настройка", [
        "«Настройки → Интерфейс → Заставка OLED».",
        "Варианты: выключена, 1, 5 или 10 минут бездействия.",
        "По умолчанию — 5 минут.",
    ]))
    story.append(PageBreak())

    section("ДИАГНОСТИКА", "Состояние приложения")
    story.append(P(
        "Экран диагностики показывает версию и время сборки, платформу, разрешение экрана, "
        "количество источников, элементов и передач EPG, занятое место и квоту хранилища. "
        "Журнала на этом экране нет — он не нужен для повседневной работы."
    ))
    story.append(Spacer(1, 2 * mm))
    story.append(P(
        "Если плейлист не загрузился, проверьте его адрес на экране «Источники», доступность "
        "сети и значение EPG. Подробные события можно включить в настройках: "
        "«Источники и данные → Подробный журнал» выводит их в консоль разработчика."
    ))
    story.append(Spacer(1, 2 * mm))
    story.append(P(
        "Служебная поверхность window.__asp на телевизоре по умолчанию отключена — она нужна "
        "разработчикам и не влияет на обычную работу. Включить её можно только флагом "
        "localStorage['asp4.debug'] = '1'; в dev-сборке и на localhost она доступна всегда. "
        "Для повседневного использования это не требуется."
    ))
    story.append(Spacer(1, 3 * mm))
    story.append(note_box("Что показывает диагностика", [
        "Приложение: версия и точное время сборки.",
        "Платформа: webOS или браузер, разрешение экрана, User-Agent.",
        "Источники: число плейлистов, элементов и передач EPG.",
        "Хранилище: сколько занято и какой общий лимит.",
    ]))
    story.append(PageBreak())

    section("ОБРАТНАЯ СВЯЗЬ", "Вопросы и сообщения об ошибках")
    story.append(P(
        "В разделе «Настройки → О приложении» есть пункт «Обратная связь». Он открывает "
        "QR-код Telegram-бота @sergplayer_bot: наведите камеру телефона или найдите бота "
        "по имени в Telegram."
    ))
    story.append(Spacer(1, 2 * mm))
    story.append(Shot(SHOTS / "feedback.jpg", 174 * mm, "Обратная связь: QR-код Telegram-бота @sergplayer_bot"))
    story.append(Spacer(1, 2 * mm))
    story.append(P(
        "Через бота можно сообщить об ошибке, задать вопрос или предложить улучшение. "
        "При описании проблемы укажите модель телевизора, версию приложения из диагностики "
        "и адрес плейлиста, на котором воспроизводится ошибка."
    ))
    story.append(Spacer(1, 3 * mm))
    story.append(note_box("Как воспользоваться", [
        "Откройте «Настройки → О приложении → Обратная связь».",
        "Наведите камеру телефона на QR-код или найдите @sergplayer_bot.",
        "Отправьте сообщение с описанием вопроса или ошибки.",
        "Закройте диалог кнопкой «Закрыть» — приложение продолжит работу.",
    ]))
    story.append(PageBreak())

    section("ПУЛЬТ", "Основные команды")
    story.append(table(
        ["Кнопка / действие", "Что делает"],
        [
            ("Стрелки", "Перемещение по интерфейсу; в плеере — перемотка"),
            ("ОК", "Открыть, выбрать, подтвердить"),
            ("Back", "Назад; из папки — к списку папок; из корня — выход"),
            ("Menu", "Действия с выбранным источником или элементом"),
            ("Красная", "Удалить источник в «Источниках»"),
            ("Зелёная", "Обновить источник"),
            ("CH+ / CH−", "Переключение каналов в плеере"),
            ("Вниз / Вверх (плеер)", "Нижние кнопки / полоса перемотки"),
        ], [55 * mm, 119 * mm],
    ))
    story.append(Spacer(1, 5 * mm))
    story.append(P(
        "Совет: если пульт поддерживает аэромышь, можно навести курсор на элемент — фокус перейдёт к нему. "
        "Но все основные действия доступны обычными стрелками и ОК."
    ))
    story.append(Spacer(1, 6 * mm))
    story.append(P("Если что-то не работает", h2))
    story.append(table(
        ["Ситуация", "Что проверить"],
        [
            ("Плейлист не загрузился", "Откройте «Источники» и проверьте адрес и текст ошибки на карточке. Убедитесь, что сеть доступна. Если сервер закрыт CORS, используйте прокси из настроек."),
            ("Нет EPG", "В M3U должен быть url-tvg. Общий гид задаётся в настройках; для больших каталогов гид стартует после входа в папку."),
            ("Поиск пуст", "Проверьте, что плейлист загружен. Поисковые системы порталов должны содержать search_on; некоторые провайдеры могут быть недоступны."),
            ("Нет каталога парсера", "Проверьте, что модуль установлен и включён. У rutor источник https://rutor.info добавляется вручную; остальные парсеры создают его сами."),
            ("Торрент не запускается", "Откройте настройки модуля Torrent (локально): он должен быть включён, статус — ready. Если локальный движок недоступен, проверьте адрес TorrServe или перезапустите приложение."),
            ("Файл с телефона не установился", "Страница определяет тип по содержимому. .ipk не ставится со страницы телефона; для модуля в zip должен быть manifest.json."),
            ("Телефон не открывает QR", "Телефон и ТВ должны быть в одной Wi-Fi сети. Сервер работает только при открытом диалоге; прошивка TV может блокировать входящий порт."),
            ("Не открывается GitHub-ссылка", "Ссылки /blob/ автоматически заменяются на raw. Для raw-файла проверьте доступ TV к GitHub."),
        ], [48 * mm, 126 * mm],
    ))
    story.append(Spacer(1, 5 * mm))
    story.append(P("Версия 4.6.1 · webOS 22+ · локальный торрент-движок · пульт, аэромышь, телефон в одной Wi-Fi сети.", small))
    doc.build(story)


cover()
build_body()
with Pdf.open(COVER) as c, Pdf.open(BODY) as b:
    out = Pdf.new()
    out.pages.extend(c.pages)
    out.pages.extend(b.pages)
    out.docinfo["/Title"] = "sergPlayer — руководство пользователя"
    out.docinfo["/Author"] = "sergPlayer"
    out.docinfo["/Subject"] = "Инструкция по работе с приложением для Smart TV"
    out.save(str(OUT))
print(OUT)
