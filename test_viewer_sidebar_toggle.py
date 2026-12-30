import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parent


class ViewerSidebarToggleTests(unittest.TestCase):
    def test_viewer_sidebar_toggle_html_and_js_contract(self):
        html = (ROOT / "site/viewer/index.html").read_text()
        js = (ROOT / "site/assets/viewer-standalone.js").read_text()

        self.assertIn('id="viewerToggleSidebar"', html)
        self.assertLess(html.index('id="viewerToggleSidebar"'), html.index('id="viewerFullscreen"'))
        self.assertIn('id="viewerImmersiveBar"', html)
        self.assertIn('id="viewerImmersiveToggleSidebar"', html)
        self.assertIn('id="viewerImmersiveExit"', html)

        self.assertIn("const desktopSidebarMedia=window.matchMedia('(min-width:901px)')", js)
        self.assertIn("function isSidebarEffectivelyHidden()", js)
        self.assertIn("function syncSidebarToggleButtons()", js)
        self.assertIn("function setSidebarHidden(hidden)", js)
        self.assertIn("document.body.classList.toggle('sidebar-hidden',sidebarHidden)", js)
        self.assertIn("if(!isSidebarEffectivelyHidden()&&wasFollowing)", js)
        self.assertIn("if(on&&!sidebarHidden)flashImmersiveBar(2600)", js)
        self.assertIn("immersiveToggleSidebarButton.blur()", js)

    def test_viewer_sidebar_toggle_is_desktop_only(self):
        css = (ROOT / "site/assets/viewer-standalone.css").read_text()

        desktop_idx = css.index("@media(min-width:901px){")
        mobile_hide_idx = css.index("@media(max-width:900px){\n #viewerToggleSidebar{display:none!important}")
        self.assertLess(desktop_idx, mobile_hide_idx)

        desktop_block = css[desktop_idx:mobile_hide_idx]
        self.assertIn("body.sidebar-hidden .viewer-workspace:not(.layout-primary){grid-template-columns:1fr}", desktop_block)
        self.assertIn("body.sidebar-hidden .viewer-workspace.layout-primary.count-2{grid-template-rows:minmax(0,1fr)}", desktop_block)
        self.assertIn("body.sidebar-hidden .viewer-workspace.layout-primary.count-3{grid-template-rows:repeat(2,minmax(0,1fr))}", desktop_block)
        self.assertIn("body.sidebar-hidden .viewer-workspace.layout-primary.count-4{grid-template-rows:repeat(3,minmax(0,1fr))}", desktop_block)
        self.assertIn("body.sidebar-hidden .viewer-ptt{display:none!important}", desktop_block)
        self.assertIn("body.immersive .viewer-immersive-bar{", desktop_block)
        self.assertIn("position:fixed;top:50%;right:0;z-index:60;", desktop_block)
        self.assertIn("body.immersive.immersive-bar-visible:not(.sidebar-hidden) .viewer-immersive-bar button,", desktop_block)
        self.assertNotIn("viewer-immersive-bar:focus-within", desktop_block)

        mobile_block = css[mobile_hide_idx:]
        self.assertIn("#viewerToggleSidebar{display:none!important}", mobile_block)
        self.assertIn(".viewer-immersive-bar{display:none!important}", mobile_block)


if __name__ == "__main__":
    unittest.main()
