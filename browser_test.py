"""Optional offline smoke test. Supply Playwright with the desired test engine."""
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parent
URL = 'https://sse.test/'
CANARY = "SSE_SAMPLE_NOT_FOR_EXPORT_514"


def check(pw, engine):
    browser = getattr(pw, engine).launch(executable_path=os.getenv(engine.upper()+"_PATH") or None)
    html = (ROOT / "index.html").read_bytes()
    for lang, mode, width in [("en-US", "light", 1180), ("zh-CN", "dark", 360)]:
        ctx = browser.new_context(offline=(engine=="chromium"), locale=lang, color_scheme=mode,
                                  viewport={"width": width, "height": 880})
        seen, errors = [], []
        def handle(r):
            if r.request.url == URL:
                r.fulfill(body=html, content_type="text/html; charset=utf-8")
            else:
                seen.append(r.request.url)
                r.abort()
        ctx.route("**/*", handle)
        p = ctx.new_page()
        p.on("pageerror", lambda err: errors.append(str(err)))
        p.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        p.set_default_timeout(12000)
        p.goto(URL)
        get = p.locator

        def download(selector):
            with p.expect_download() as dl:
                get(selector).click()
            return dl.value.path().read_bytes()

        def upload(name, body):
            get("#file").set_input_files({"name":name, "mimeType":"application/octet-stream", "buffer":body})

        def load(key):
            get("#demo").select_option(key)
            get("#load").click()

        def fit():
            assert p.evaluate("document.documentElement.scrollWidth <= innerWidth+1")

        expect(get("#buffered")).to_have_text("3")
        expect(get("#sent")).to_have_text("2")
        expect(get("#intact")).to_have_text("🌊")
        expect(get("#broken")).to_have_text("���")
        expect(get("#left")).to_have_text("F0 9F")
        expect(get("#right")).to_have_text("8C 8A")
        assert p.locator("html").get_attribute("lang") == ("en" if lang=="en-US" else lang)
        fit()
        assert download("#case") == (ROOT/"examples/tail.case.json").read_bytes()
        get("#choices button").last.click()
        expect(get("#left")).to_have_text("F0 9F 8C")
        get("#lang").click()
        expect(get("#left")).to_have_text("F0 9F 8C")
        get("#lang").click()
        get("#pending").click()
        expect(get("#lastData pre")).to_have_text("[DONE]")
        get("#problems").check()
        assert get("#events details").count() == 1
        load("word")
        expect(get("#text")).to_have_text("Morning tide")
        get("#strict").check()
        expect(get("#text")).to_have_text("Morning")
        load("full")
        expect(get("#queued")).to_have_text("0")
        expect(get("#strictOption")).to_be_hidden()
        for key, text in [("messages","你好"),("responses","A short response."),("chat","Hello world")]:
            load(key)
            expect(get("#text")).to_have_text(text)
            expect(get("#sent")).to_have_text("2" if key!="chat" else "3")
        load("har")
        assert get("#entry option").count() == 3
        expect(get("#text")).to_have_text("Hi 🌊")
        get("#entry").select_option("1")
        expect(get("#export")).to_be_disabled()
        get("#loadBody").click()
        expect(get("#sent")).to_have_text("4")
        body = download("#saveSse")
        assert b'count_pages' in body and b'lookup_city' in body
        assert b'count_pages' not in download("#case")
        get("#entry").select_option("2")
        expect(get("#loadBody")).to_be_disabled()
        expect(get("#saveSse")).to_be_disabled()
        assert not get("#input").input_value()
        get("#forget").click()
        fit()

        text = "é 海 🚃 " + CANARY + " <b>don't render</b>"
        data = json.dumps({"choices":[{"delta":{"content":text}}]},ensure_ascii=False)
        wire = ("event: " + CANARY + "\r\ndata: " + data + "\r\n\r\ndata: [DONE]\r\n").encode()
        har = {"log":{"entries":[{},{"request":{"url":"https://example.invalid/"+CANARY},
                          "response":{"content":{"mimeType":"text/event-stream","text":wire.decode()}}}]}}
        upload(CANARY+".har.json", json.dumps(har).encode())
        expect(get("#entry")).to_be_visible()
        assert CANARY not in get("body").text_content()
        expect(get("#case")).to_be_disabled()
        get("#loadBody").click()
        expect(get("#text")).to_have_text(text)
        assert get("#text b").count()==0
        assert download("#saveSse")==wire
        assert CANARY.encode() in download("#export")
        app=download("#app")
        assert CANARY.encode() not in app and b"function wireReport(source)" in app
        clone=ctx.new_page()
        clone.route("https://download.test/**", lambda r:r.fulfill(body=app,content_type="text/html; charset=utf-8"))
        clone.goto("https://download.test/")
        expect(clone.locator("#sent")).to_have_text("2")
        assert CANARY not in clone.locator("body").text_content()
        clone.close()
        summary=download("#summary")
        assert CANARY.encode() not in summary and json.loads(summary)["events"]==2
        get("#point").select_option("3")
        expect(get("#intact")).to_have_text("海")
        get("#choices button").last.click()
        case = download("#case")
        assert case.decode() == get("#caseData").text_content()
        assert CANARY.encode() not in case and json.loads(case)["width"]==3
        upload("split.case.json",case)
        expect(get("#text")).to_have_text("Hi 海")
        expect(get("#left")).to_have_text("E6 B5")
        assert CANARY not in get("body").text_content()
        assert case == download("#case")
        fit()

        altered = json.loads(case)
        altered["chunksBase64"][0] += "YQ=="
        for name, blob in [("bad.case.json", json.dumps(altered).encode()),("bad.sse",b"\xfe"),
                           ("no.har", b'{"log":{"entries":[]}}'),("bad.har",CANARY.encode())]:
            upload(name,blob)
            expect(get("#status")).to_have_class("error")
            expect(get("#analysis")).to_be_hidden()
            expect(get("#case")).to_be_disabled()
            assert not get("#input").input_value()

        get("#input").fill("data: {}\n\n"*703+"data: "+CANARY)
        get("#parse").click()
        expect(get("#buffered")).to_have_text("704")
        assert get("#events details").count()==50
        get("#pending").click()
        expect(get("#lastData pre")).to_have_text(CANARY)
        get("#input").fill("data: [DONE]\n\n")
        expect(get("#case")).to_be_disabled()
        assert CANARY not in get("body").text_content()
        get("#parse").click()
        expect(get("#sent")).to_have_text("1")
        assert get("#scope").is_hidden()
        get("#clear").click()
        assert not get("#input").input_value()
        assert get("#file").input_value()==""
        assert not errors and not seen, (errors,seen)
        for w in (320,375,480,770,800,980):
            p.set_viewport_size({"width":w,"height":880})
            load("tail")
            fit()
            load("har")
            fit()
        ctx.close()
        print(engine,browser.version,lang,"OK · framing, UTF-8, HAR, exports, replay, pagination, layout")
    browser.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        check(pw, os.getenv("TEST_ENGINE","chromium"))
