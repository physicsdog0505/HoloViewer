from pathlib import Path


ROOT = Path(__file__).resolve().parent


def test_viewer_sidebar_toggle_html_and_js_contract():
    html = (ROOT / "site/viewer/index.html").read_text()
    js = (ROOT / "site/assets/viewer-standalone.js").read_text()

    assert 'id="viewerToggleSidebar"' in html
    assert html.index('id="viewerToggleSidebar"') < html.index('id="viewerFullscreen"')
    assert 'id="viewerImmersiveBar"' in html
    assert 'id="viewerImmersiveToggleSidebar"' in html
    assert 'id="viewerImmersiveExit"' in html

    assert "const desktopSidebarMedia=window.matchMedia('(min-width:901px)')" in js
    assert "function isSidebarEffectivelyHidden()" in js
    assert "function syncSidebarToggleButtons()" in js
    assert "function setSidebarHidden(hidden)" in js
    assert "document.body.classList.toggle('sidebar-hidden',sidebarHidden)" in js
    assert "if(!isSidebarEffectivelyHidden()&&wasFollowing)" in js
    assert "if(on&&!sidebarHidden)flashImmersiveBar(2600)" in js
    assert "immersiveToggleSidebarButton.blur()" in js


def test_viewer_sidebar_toggle_is_desktop_only():
    css = (ROOT / "site/assets/viewer-standalone.css").read_text()

    desktop_idx = css.index("@media(min-width:901px){")
    mobile_hide_idx = css.index("@media(max-width:900px){\n #viewerToggleSidebar{display:none!important}")
    assert desktop_idx < mobile_hide_idx

    desktop_block = css[desktop_idx:mobile_hide_idx]
    assert "body.sidebar-hidden .viewer-workspace:not(.layout-primary){grid-template-columns:1fr}" in desktop_block
    assert "body.sidebar-hidden .viewer-workspace.layout-primary.count-2{grid-template-rows:minmax(0,1fr)}" in desktop_block
    assert "body.sidebar-hidden .viewer-workspace.layout-primary.count-3{grid-template-rows:repeat(2,minmax(0,1fr))}" in desktop_block
    assert "body.sidebar-hidden .viewer-workspace.layout-primary.count-4{grid-template-rows:repeat(3,minmax(0,1fr))}" in desktop_block
    assert "body.sidebar-hidden .viewer-ptt{display:none!important}" in desktop_block
    assert "body.immersive .viewer-immersive-bar{" in desktop_block
    assert "position:fixed;top:50%;right:0;z-index:60;" in desktop_block
    assert "body.immersive.immersive-bar-visible:not(.sidebar-hidden) .viewer-immersive-bar button," in desktop_block
    assert "viewer-immersive-bar:focus-within" not in desktop_block

    mobile_block = css[mobile_hide_idx:]
    assert "#viewerToggleSidebar{display:none!important}" in mobile_block
    assert ".viewer-immersive-bar{display:none!important}" in mobile_block
