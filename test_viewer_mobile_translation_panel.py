import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parent


class ViewerMobileTranslationPanelTests(unittest.TestCase):
    def test_portrait_translation_panel_contract(self):
        html = (ROOT / "site/viewer/index.html").read_text()
        css = (ROOT / "site/assets/viewer-standalone.css").read_text()
        js = (ROOT / "site/assets/viewer-standalone.js").read_text()

        self.assertIn('id="mobileSubtitlePanel"', html)
        self.assertLess(html.index('id="mobileSubtitlePanel"'), html.index('class="ptt-heading"'))
        self.assertIn('id="mobileSubtitleControl"', html)
        self.assertIn('id="mobileSubtitleSwitch"', html)
        self.assertLess(html.index('id="pttShowFloor"'), html.index('id="mobileSubtitleSwitch"'))
        self.assertNotIn('id="mobileSubtitleToggle"', html)
        self.assertIn("@media(max-width:760px) and (orientation:portrait)", css)
        self.assertIn(
            ".viewer-local-subtitle-overlay,.player-chrome-bar .viewer-subtitle-ai-meta{display:none!important}",
            css,
        )
        self.assertIn(".mobile-subtitle-control[hidden]{display:none!important}", css)
        self.assertIn("-webkit-text-stroke:2px var(--subtitle-stroke-color,#111111)", css)
        self.assertIn(
            "const mobilePortraitMedia=window.matchMedia('(max-width:760px) and (orientation:portrait)')",
            js,
        )
        self.assertIn("holoviewer-mobile-subtitle-open", js)
        self.assertIn("mobileSubtitleSwitch?.addEventListener('change'", js)
        self.assertIn("viewerSubtitleColorForCue(cue)", js)
        self.assertIn("renderMobileSubtitlePanel()", js)

    def test_portrait_translation_panel_keeps_landscape_isolated(self):
        css = (ROOT / "site/assets/viewer-standalone.css").read_text()

        portrait = css.index("@media(max-width:760px) and (orientation:portrait)")
        landscape = css.index("@media(max-width:900px) and (orientation:landscape)")
        self.assertLess(portrait, landscape)

        landscape_end = css.index(".viewer-local-subtitle-panel", landscape)
        landscape_block = css[landscape:landscape_end]
        self.assertNotIn("mobile-subtitle-panel", landscape_block)


if __name__ == "__main__":
    unittest.main()
