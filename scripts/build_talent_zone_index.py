#!/usr/bin/env python3
"""Build static Talent Zone index JSON (reusable across Hololive talents).

Separates:
  - vods: Live stream VODs (with zh-TW subtitle availability + music/v1 tracklists)
  - music_videos: Channel Original Songs & Covers (kept out of site-wide VOD list)
  - non_live_videos: Channel non-live specials & Shorts (kept out of site-wide VOD list)
"""

from __future__ import annotations

import argparse
import collections
import glob
import json
import os
import re
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_SQLITE = Path.home() / ".holoviewer" / "hololive_history_66.sqlite3"
DEFAULT_STAGED_SUBS = (
    Path.home()
    / ".holoviewer"
    / "vod-subtitle-publication"
    / "staged-assets"
    / "data"
    / "subtitles"
    / "videos"
)
DEFAULT_MUSIC_STREAMS = REPO_ROOT / "site" / "music" / "v1" / "streams"
DEFAULT_TALENT_STATIC_DIR = Path.home() / ".holoviewer" / "talent-static-publication"

TALENT_CONFIGS: dict[str, dict[str, Any]] = {
    "ayame": {
        "slug": "ayame",
        "channel_id": "UC7fk0CB07ly8oSl0aqKkqFg",
        "name_zh": "百鬼綾目",
        "nickname_zh": "百鬼大小姐",
        "name_jp": "百鬼あやめ",
        "name_en": "Nakiri Ayame",
        "generation": "hololive JP 2期生",
        "debut_date": "2018-09-03",
        "birthday": "12-13",
        "oshi_mark": "😈",
        "fan_name": "百鬼組",
        "greeting": "こんちなきり！",
        "zone_subtitle": "百鬼組集散地",
        "eyebrow_i18n": {
            "zh": "百鬼組集散地 · HOLOLIVE JP 2期生",
            "ja": "百鬼組アーカイブ · HOLOLIVE JP 2期生",
            "en": "NAKIRIGUMI HUB · HOLOLIVE JP GEN 2",
        },
        "energy_btn_i18n": {
            "zh": "✦ 補充百鬼能量",
            "ja": "✦ 百鬼リウム補給",
            "en": "✦ Nakirium Boost",
        },
        "energy_kicker_i18n": {
            "zh": "✦ 百鬼能量補給",
            "ja": "✦ 百鬼リウム補給",
            "en": "✦ NAKIRIUM DOSE",
        },
        "hero_slides": [
            {"src": "/assets/talent/ayame/hero-classic.jpg", "pos": "50% 15%", "url": "https://x.com/physics_dog/status/2074187034776969629"},
            {"src": "/assets/talent/ayame/hero-new-outfit.jpg", "pos": "50% 14%", "url": "https://x.com/physics_dog/status/1974371792698675299"},
            {"src": "/assets/talent/ayame/hero-maid.jpg", "pos": "50% 16%", "url": "https://x.com/physics_dog/status/2053747235742167471"},
            {"src": "/assets/talent/ayame/hero-birthday-2025.jpg", "pos": "50% 12%", "url": "https://x.com/physics_dog/status/2000392414922784958"},
            {"src": "/assets/talent/ayame/hero-military.jpg", "pos": "50% 12%", "url": "https://x.com/physics_dog/status/1988867787205337421"},
        ],
        "official_url": "https://hololive.hololivepro.com/talents/nakiri-ayame/",
        "bio": "😈バーチャル鬼神😈の百鬼あやめ (なきり あやめ)というぞ✨式神と共に幽世からやってきた！ 実は生徒会長もやっていたり… 色々なことを放送して現世の皆と仲良くしていけたらいいなと思っている！ 💭母上：【@nana_kaguraaa】",
        "tagline": "😈バーチャル鬼神😈の百鬼あやめ (なきり あやめ)というぞ✨式神と共に幽世からやってきた！ 実は生徒会長もやっていたり… 色々なことを放送して現世の皆と仲良くしていけたらいいなと思っている！ 💭母上：【@nana_kaguraaa】",
        "theme": {
            "accent": "#a64b5a",
            "accent_soft": "#f7ecef",
            "accent_deep": "#7c3240",
            "gold": "#b8925a",
        },
        "youtube_url": "https://www.youtube.com/@NakiriAyame",
        "illustrator": {
            "handle": "@physics_dog",
            "label": "@physics_dog",
            "url": "https://x.com/physics_dog",
        },
        "links": [
            {"id": "youtube", "label": "Nakiri Ayame Ch.", "sub": "YouTube · @NakiriAyame", "avatar": "/assets/talent/ayame/avatar-yt.jpg", "url": "https://www.youtube.com/@NakiriAyame"},
            {"id": "twitter", "label": "百鬼あやめ", "sub": "X 主帳 · @nakiriayame", "avatar": "/assets/talent/ayame/avatar-x-main.jpg", "url": "https://x.com/nakiriayame"},
            {"id": "twitter_sub", "label": "余", "sub": "X 小帳 · @YODAYOsub", "avatar": "/assets/talent/ayame/avatar-x-sub.jpg", "url": "https://x.com/YODAYOsub"},
        ],
        "avatar_url": "https://yt3.googleusercontent.com/X6pC0hS8nK2R5e2W4m6o3yN0j3Y8fQ2K4fG9R2jM5z8qQ0=s176-c-k-c0x00ffffff-no-rj",
        "unit_presets": [
            {"id": "gen2", "label": "2期生", "members": ["subaru", "aqua", "shion", "choco"]},
            {"id": "fams", "label": "FAMS", "members": ["fubuki", "mio", "subaru"]},
            {"id": "okfams", "label": "OKFAMS", "members": ["okayu", "korone", "fubuki", "mio", "subaru"]},
            {"id": "manji", "label": "卍組", "members": ["aqua", "shion"]},
            {"id": "onishio", "label": "鬼栞（あやシオン）", "members": ["shion"]},
            {"id": "ayarobo", "label": "あやロボ", "members": ["roboco"]},
        ],
        "non_live_ids": {
            "original": ["aOcYn6YAO5E", "GDCq9cNnk50", "irMD1KMIYE4", "ECkxzFgbJqQ"],
            "cover": ["isKfR7BopUU", "mySACB_aVAE", "k4IJROgvWHc", "eGfyyU9qouA", "z1W4c7ym49Y", "uTO0KnDsVH0"],
            "special": ["jZDCbRsBf7s", "YrYgXgPbxmI"],
            "shorts": ["qq5Cm2vrg4s", "nSAt9UDpqhI", "kvw9xAlppR8"],
        },
        "featured_vod_ids": [
            "uRa-uLMea7w",  # 2025-09-03 7週年3D LIVE ～天女繚華～
            "d4l17lJKhDE",  # 2024-12-13 生誕祭2024 Dream Festival!!
            "FOai83VIogA",  # 2023-12-13 生誕祭2023 Shoot the heart
            "mwJGZ8YU7o4",  # 2022-09-03 4週年3D LIVE
            "bn7OaRnM9-A",  # 2021-12-13 4th BirthDay 3D LIVE
            "N0mQHlL7Qo4",  # 2021-10-02 3週年3D LIVE
        ],
        "announcements": [
            {
                "id": "ayafubumi-1st-live",
                "kind": "live",
                "tag": "LIVE 情報",
                "tag_i18n": {"zh": "LIVE 情報", "ja": "LIVE 情報", "en": "LIVE"},
                "title": "AyaFubuMi 1st Live「百花繚乱あやふぶみ」開催決定！",
                "title_i18n": {
                    "zh": "AyaFubuMi 1st Live「百花繚乱あやふぶみ」開催決定！",
                    "ja": "AyaFubuMi 1st Live「百花繚乱あやふぶみ」開催決定！",
                    "en": "AyaFubuMi 1st Live \"Hyakka Ryoran AyaFubuMi\" Announced!",
                },
                "meta": "2027/02/13 (六) 陽花の宴 ・ 02/14 (日) 月華の宴 ｜ 有明アリーナ ＆ 線上配信（白上フブキ・百鬼あやめ・大神ミオ）",
                "meta_i18n": {
                    "zh": "2027/02/13 (六) 陽花の宴 ・ 02/14 (日) 月華の宴 ｜ 有明アリーナ ＆ 線上配信（白上フブキ・百鬼あやめ・大神ミオ）",
                    "ja": "2027/02/13 (土) 陽花の宴 ・ 02/14 (日) 月華の宴 ｜ 有明アリーナ ＆ オンライン配信",
                    "en": "Feb 13–14, 2027 · Ariake Arena & Streaming (Fubuki · Ayame · Mio)",
                },
                "event_date": "2027-02-13T18:00:00+09:00",
                "expires_at": "2027-02-16T00:00:00+09:00",
                "url": "https://hyakka-ryoran-ayafubumi.hololivepro.com",
            },
            {
                "id": "ayame-birthday-2026-goods",
                "kind": "goods",
                "tag": "生日周邊",
                "tag_i18n": {"zh": "生日周邊", "ja": "誕生日グッズ", "en": "BD GOODS"},
                "title": "百鬼あやめ 誕生日記念2026 周邊開放預購！",
                "title_i18n": {
                    "zh": "百鬼あやめ 誕生日記念2026 周邊開放預購！",
                    "ja": "百鬼あやめ 誕生日記念2026 グッズ受注販売中！",
                    "en": "Nakiri Ayame Birthday 2026 Merch Now Available!",
                },
                "meta": "百鬼組法被・和風女僕娃娃・ASMR 語音等｜受注至 2027/01/18 18:00 JST",
                "meta_i18n": {
                    "zh": "百鬼組法被・和風女僕娃娃・ASMR 語音等｜受注至 2027/01/18 18:00 JST",
                    "ja": "百鬼組法被・和風メイドぬいぐるみ・ASMRボイス等｜受注締切 2027/01/18 18:00 JST",
                    "en": "Nakiri-gumi Happi, Maid Plush, ASMR Voice & more · Until Jan 18, 2027",
                },
                "cta_i18n": {
                    "zh": "官方商店 ↗",
                    "ja": "公式ショップ ↗",
                    "en": "Official Shop ↗",
                },
                "countdown_label_i18n": {
                    "zh": "剩餘 {n} 天",
                    "ja": "残り {n} 日",
                    "en": "{n}d left",
                },
                "event_date": "2027-01-18T18:00:00+09:00",
                "expires_at": "2027-01-19T00:00:00+09:00",
                "url": "https://shop.hololivepro.com/products/nakiriayame_birthday_2026",
            },
        ],
        "voice_packs_credit": {
            "name": "余のinfo（非公式）",
            "handle": "@Yosan_info",
            "updated_at": "2026-12-15",
            "url": "https://x.com/Yosan_info/status/2094643920726814899",
        },
        "voice_packs": [
            # 追加 2（2026-12-15）— newest first
            {"title": "日常ささやき「酔っちゃった、甘えてもいい？」ボイス", "title_zh": "日常耳語「喝醉了，可以對你撒嬌嗎？」語音", "title_en": "Everyday Whisper: \"I'm Tipsy, Can I Be Spoiled?\"", "kind": "asmr", "url": "https://shop.hololivepro.com/products/hololive_asmr_tipsyandneedingyou"},
            {"title": "誕生日記念ボイス2026", "title_zh": "2026 生日紀念語音", "title_en": "Birthday Celebration 2026 Voice", "kind": "milestone", "note_zh": "全套組特典語音至 2027/01/18 18:00 JST", "note_ja": "フルセット特典ボイスは 1/18 18:00 JST まで", "note_en": "Full-set bonus voice until Jan 18, 2027 18:00 JST", "url": "https://shop.hololivepro.com/products/nakiriayame_birthday_2026"},
            {"title": "クリスマスボイス2026", "title_zh": "2026 聖誕節語音", "title_en": "Christmas Voice 2026", "kind": "situation", "url": "https://shop.hololivepro.com/products/hololive_christmasaudiostory_2026"},
            {"title": "日常ささやき「お手紙」ボイス", "title_zh": "日常耳語「給你的信」語音", "title_en": "Everyday Whisper: \"A Letter for You\"", "kind": "asmr", "url": "https://shop.hololivepro.com/products/hololive_asmr_myfeelingsinkedonpaper"},
            {"title": "日常ささやき「密室」ボイス", "title_zh": "日常耳語「密室獨處」語音", "title_en": "Everyday Whisper: \"Alone in a Secret Space\"", "kind": "asmr", "url": "https://shop.hololivepro.com/products/hololive_asmr_secretspace"},
            {"title": "ホロライブ「もしかして、推し変したの…？」ボイス", "title_zh": "「你該不會……換推了吧？」語音", "title_en": "\"Wait... Did You Change Your Oshi?\" Voice", "kind": "situation", "url": "https://shop.hololivepro.com/products/hololive_imnotyouroshianymore"},
            # 追加 1（2026-09-12）
            {"title": "日常ささやき「かまってちゃん」ASMRボイス", "title_zh": "日常耳語「想討拍黏人精」ASMR 語音", "title_en": "Everyday Whisper: \"Too Clingy\" ASMR", "kind": "asmr", "url": "https://shop.hololivepro.com/products/hololive_asmr_tooclingy"},
            {"title": "活動8周年記念ボイス", "title_zh": "出道 8 週年紀念語音", "title_en": "8th Anniversary Voice", "kind": "milestone", "url": "https://shop.hololivepro.com/products/nakiriayame_anniversary_8th"},
            # 主文（2026.9 最新版，由新到舊）
            {"title": "ホロライブ 日常ささやき「キミを心配してくれる」ボイス", "title_zh": "日常耳語「替你擔心的她」語音", "title_en": "Everyday Whisper: \"Worried About You\"", "kind": "asmr", "url": "https://shop.hololivepro.com/products/hololive_asmr_worriedaboutyou"},
            {"title": "ホロライブドキドキの極ボイス", "title_zh": "極致心跳加速語音", "title_en": "Making Your Heart Race Voice", "kind": "situation", "url": "https://shop.hololivepro.com/products/hololive_makingyourheartracevoice"},
            {"title": "お隣さんASMRシリーズ「お隣はあやめちゃんち」", "title_zh": "鄰居 ASMR 系列「隔壁住著綾目醬」", "title_en": "Neighbor ASMR: \"Your Neighbor Ayame-chan\"", "kind": "asmr", "url": "https://shop.hololivepro.com/products/nakiriayame_asmr_yourneighborayamechan?variant=51909568102620"},
            {"title": "日常ささやき「いっしょに作業」ASMRボイス", "title_zh": "日常耳語「一起工作／讀書」ASMR 語音", "title_en": "Everyday Whisper: \"Coworking With You\" ASMR", "kind": "asmr", "url": "https://shop.hololivepro.com/products/hololive_asmr_coworkingwithyou"},
            {"title": "ホロライブ「ひと夏の淡い想い出」ボイス", "title_zh": "「仲夏的淡淡回憶」語音", "title_en": "\"Simmering Summer Sentiments\" Voice", "kind": "situation", "url": "https://shop.hololivepro.com/products/hololive_simmeringsummersentiments"},
            {"title": "日常ささやき「おつかれさま」ASMRボイス", "title_zh": "日常耳語「今天辛苦了」ASMR 語音", "title_en": "Everyday Whisper: \"Good Work Today\" ASMR", "kind": "asmr", "url": "https://shop.hololivepro.com/products/hololive_asmr_goodworktoday"},
            {"title": "ホロライブ「秘密の雨の日」ボイス", "title_zh": "「秘密的雨天」語音", "title_en": "\"A Secret Rainy Day\" Voice", "kind": "situation", "url": "https://shop.hololivepro.com/products/hololive_asecretrainyday"},
            {"title": "日常ささやき「なでてほめてくれる」ASMRボイス", "title_zh": "日常耳語「摸頭稱讚你」ASMR 語音", "title_en": "Everyday Whisper: \"You Deserve Headpats\" ASMR", "kind": "asmr", "url": "https://shop.hololivepro.com/products/hololive_asmr_youdeserveheadpats"},
            {"title": "ホロライブわがままボイス", "title_zh": "任性撒嬌語音", "title_en": "\"I'm Cute, Listen to Me\" Spoiled Voice", "kind": "situation", "url": "https://shop.hololivepro.com/products/hololive_imcutelistentomespoiled"},
            {"title": "日常ささやき「やさしく教えてくれる」ASMRボイス", "title_zh": "日常耳語「溫柔教導你」ASMR 語音", "title_en": "Everyday Whisper: \"Your Patient Teacher\" ASMR", "kind": "asmr", "url": "https://shop.hololivepro.com/products/hololive_asmr_yourpatientteacher"},
            {"title": "ホロライブアイドル活動ボイス", "title_zh": "偶像活動日常語音", "title_en": "Life as an Idol Voice", "kind": "situation", "url": "https://shop.hololivepro.com/products/hololive_lifeasanidolvoice"},
            {"title": "いろはにほへっと あやふぶみボイスドラマ", "title_zh": "AyaFubuMi 連動廣播劇", "title_en": "Irohanihohetto AyaFubuMi Voice Drama", "kind": "situation", "note_zh": "白上吹雪・百鬼あやめ・大神澪 連動廣播劇", "note_ja": "いろはにほへっと あやふぶみ ユニットボイスドラマ", "note_en": "AyaFubuMi unit voice drama", "url": "https://shop.hololivepro.com/products/irohanihohettoayafubumi_ayafubumisextraordinaryrandrexcursion"},
            {"title": "日常ささやき「悩んでいるキミを慰めてくれる」ASMRボイス", "title_zh": "日常耳語「安慰煩惱中的你」ASMR 語音", "title_en": "Everyday Whisper: \"Haven for the Blues\" ASMR", "kind": "asmr", "url": "https://shop.hololivepro.com/products/hololive_asmr_havenfortheblues"},
            {"title": "日常ささやき「寝落ち電話で甘やかしてくれる」ASMRボイス", "title_zh": "日常耳語「睡前通話寵溺你」ASMR 語音", "title_en": "Everyday Whisper: \"Falling Asleep on the Phone\" ASMR", "kind": "asmr", "url": "https://shop.hololivepro.com/products/hololive_asmr_fallingasleeponthephonewithyou"},
            {"title": "日常ささやき「優しく起こしてくれる」ASMRボイス", "title_zh": "日常耳語「溫柔叫你起床」ASMR 語音", "title_en": "Everyday Whisper: \"Getting Up Bright and Early\" ASMR", "kind": "asmr", "url": "https://shop.hololivepro.com/products/hololive_asmr_gettingupbrightandearly?variant=47446559162588"},
            {"title": "ホロライブやきもちボイス", "title_zh": "吃醋鬧彆扭語音", "title_en": "\"Hmph! Don't Make Me Jealous\" Voice", "kind": "situation", "url": "https://shop.hololivepro.com/products/hololive_hmphdontmakemejealous"},
            {"title": "誕生日記念ボイス2025", "title_zh": "2025 生日紀念語音", "title_en": "Birthday Celebration 2025 Voice", "kind": "milestone", "url": "https://shop.hololivepro.com/products/nakiriayame_birthday_2025"},
            {"title": "日常ささやき「上手なキミにからかわれちゃう」ASMRボイス", "title_zh": "日常耳語「被很會撩的你捉弄」ASMR 語音", "title_en": "Everyday Whisper: \"Teasing Me Softly\" ASMR", "kind": "asmr", "url": "https://shop.hololivepro.com/products/hololive_asmr_teasingmesoftly?variant=47347862077660"},
            {"title": "ホロライブゲームシチュエーションボイス", "title_zh": "一起打遊戲情境語音", "title_en": "Gaming Situation Voice", "kind": "situation", "url": "https://shop.hololivepro.com/products/hololive_gamingvoice?variant=47098501005532"},
            {"title": "日常ささやき「キミに執着しちゃう」ASMRボイス", "title_zh": "日常耳語「對你產生執著」ASMR 語音", "title_en": "Everyday Whisper: \"Super Obsessed\" ASMR", "kind": "asmr", "url": "https://shop.hololivepro.com/products/hololive_asmr_superobsessed?variant=46995270795484"},
            {"title": "日常ささやき「キミとつながる電話」ボイス", "title_zh": "日常耳語「與你連線的電話」語音", "title_en": "Everyday Whisper: \"Connecting Through the Phone\"", "kind": "asmr", "url": "https://shop.hololivepro.com/products/hololive_asmr_connectingthroughthephone?variant=46909631135964"},
            {"title": "活動7周年記念ボイス", "title_zh": "出道 7 週年紀念語音", "title_en": "7th Anniversary Voice", "kind": "milestone", "url": "https://shop.hololivepro.com/products/nakiriayame_anniversary_7th?variant=46876359327964"},
            {"title": "日常ささやき「涼しいお部屋でダラダラ」ボイス", "title_zh": "日常耳語「在涼爽房間裡一起耍廢」語音", "title_en": "Everyday Whisper: \"Chillin' in the Chill Room\"", "kind": "asmr", "url": "https://shop.hololivepro.com/products/hololive_asmr_chillininthechillroom?variant=46732233048284"},
            {"title": "ホロライブ どっちが好き？甘え♡甘やかしボイス", "title_zh": "你喜歡哪一種？撒嬌♡寵溺語音", "title_en": "\"To Pamper or to Be Pampered\" Voice", "kind": "situation", "url": "https://shop.hololivepro.com/products/hololive_topamperortobepampered?variant=46510355480796"},
            {"title": "百鬼あやめ「鬼の温泉郷でひと休み」ASMRボイス", "title_zh": "百鬼あやめ「在鬼之溫泉鄉小憩片刻」ASMR 語音", "title_en": "ASMR: \"Resting at the Oni's Hot Spring\"", "kind": "asmr", "url": "https://shop.hololivepro.com/products/nakiriayame_asmr_restingattheonishotspring?variant=46379699208412"},
            {"title": "日常ささやき「寝かしつけてくれる」ボイス", "title_zh": "日常耳語「哄你入睡」語音", "title_en": "Everyday Whisper: \"Putting You to Sleep\"", "kind": "asmr", "url": "https://shop.hololivepro.com/products/hololive_asmr_puttingyoutosleep?variant=46244459348188"},
            {"title": "あやめのバレンタインボイス", "title_zh": "綾目的情人節語音", "title_en": "Ayame's Valentine Voice", "kind": "situation", "url": "https://shop.hololivepro.com/products/nakiriayame_ayamesvalentinemerch"},
            {"title": "日常ささやき「君と焚き火でくつろぐ」ボイス", "title_zh": "日常耳語「和你圍著營火放鬆」語音", "title_en": "Everyday Whisper: \"Chillin' by the Campfire\"", "kind": "asmr", "url": "https://shop.hololivepro.com/products/hololive_asmr_chillinbythecampfire?variant=46102022652124"},
            {"title": "日常ささやき「優しく諭してくれる」ボイス", "title_zh": "日常耳語「溫柔開導你」語音", "title_en": "Everyday Whisper: \"Tender Words of Solace\"", "kind": "asmr", "url": "https://shop.hololivepro.com/products/hololive_asmr_tenderwordsofsolace?variant=45908410859740"},
            {"title": "誕生日記念ボイス2024", "title_zh": "2024 生日紀念語音", "title_en": "Birthday Celebration 2024 Voice", "kind": "milestone", "url": "https://shop.hololivepro.com/products/nakiriayame_bd2024?variant=46800984932572"},
            {"title": "デレの極ボイス【ヤンデレ】", "title_zh": "極致嬌羞語音【病嬌篇】", "title_en": "Extreme Love Voice [Yandere]", "kind": "situation", "url": "https://shop.hololivepro.com/products/hololive_4types_extremelovevoice?variant=45546869391580"},
            {"title": "活動6周年記念ボイス", "title_zh": "出道 6 週年紀念語音", "title_en": "6th Anniversary Voice", "kind": "milestone", "url": "https://shop.hololivepro.com/products/nakiriayame_an6th"},
            {"title": "「寝る前にもうちょっとだけお喋りしよ？」ASMRボイス", "title_zh": "「睡前再多聊一下下好嗎？」ASMR 語音", "title_en": "ASMR: \"Chatting Before Bed\"", "kind": "asmr", "url": "https://shop.hololivepro.com/products/nakiriayame_asmr_chattingbeforebed"},
            {"title": "日常ささやき「優しく耳かき」ボイス", "title_zh": "日常耳語「溫柔掏耳朵」語音", "title_en": "Everyday Whisper: \"Gentle Ear Cleaning\"", "kind": "asmr", "url": "https://shop.hololivepro.com/products/hololive_asmr_gentleearcleaning?variant=44853777301724"},
            {"title": "誕生日記念ボイス2023", "title_zh": "2023 生日紀念語音", "title_en": "Birthday Celebration 2023 Voice", "kind": "milestone", "url": "https://shop.hololivepro.com/products/nakiriayame_bd2023"},
            {"title": "活動5周年記念ボイス", "title_zh": "出道 5 週年紀念語音", "title_en": "5th Anniversary Voice", "kind": "milestone", "url": "https://shop.hololivepro.com/products/nakiriayame_an5th"},
            {"title": "新衣装記念ボイス2023", "title_zh": "2023 新衣裝紀念語音", "title_en": "New Outfit Celebration 2023 Voice", "kind": "milestone", "url": "https://shop.hololivepro.com/products/nakiriayame_nc2023"},
            {"title": "活動4周年記念ボイス", "title_zh": "出道 4 週年紀念語音", "title_en": "4th Anniversary Voice", "kind": "milestone", "url": "https://shop.hololivepro.com/products/nakiriayame_an4th"},
            {"title": "誕生日記念ボイス2021", "title_zh": "2021 生日紀念語音", "title_en": "Birthday Celebration 2021 Voice", "kind": "milestone", "url": "https://shop.hololivepro.com/collections/nakiriayame/products/nakiriayame_bd2021"},
            {"title": "スターティングボイス", "title_zh": "入門自我介紹語音（Starting Voice）", "title_en": "Starting Voice", "kind": "milestone", "note_zh": "常駐入門自我介紹語音", "note_ja": "常設スターティングボイス", "note_en": "Permanent starter voice pack", "url": "https://shop.hololivepro.com/products/startingvoice_nakiriayame"},
            {"title": "初ボイス / 活動1–3周年記念 / 誕生日記念2020（アーカイブ）", "title_zh": "初期語音歸檔合輯（初語音・1–3 週年・2020 生日）", "title_en": "Voice Archive (Debut, 1st–3rd Anniv., Birthday 2020)", "kind": "milestone", "note_zh": "含初ボイス、1–3 週年、2020 生日語音合輯", "note_ja": "初ボイス・1〜3周年記念・誕生日2020 アーカイブ", "note_en": "Archive bundle: Debut, 1st–3rd Anniv., Birthday 2020", "url": "https://shop.hololivepro.com/products/nakiriayame_voicearchive"},
        ],
    },
    "roboco": {
        "slug": "roboco",
        "channel_id": "UCDqI2jOz0weumE8s7paEk6g",
        "name_zh": "蘿蔔子",
        "nickname_zh": "蘿蔔子",
        "name_jp": "ロボ子さん",
        "name_en": "Robocosan",
        "generation": "hololive JP 0期生",
        "debut_date": "2018-03-04",
        "birthday": "05-23",
        "oshi_mark": "🤖",
        "fan_name": "電池君",
        "greeting": "はろーぼー！",
        "zone_subtitle": "電池君充電站",
        "eyebrow_i18n": {
            "zh": "電池君充電站 · HOLOLIVE JP 0期生",
            "ja": "ろぼさー充電ステーション · HOLOLIVE JP 0期生",
            "en": "ROBOSA CHARGING STATION · HOLOLIVE JP GEN 0",
        },
        "energy_btn_i18n": {
            "zh": "⚡ 補充蘿蔔電力",
            "ja": "⚡ ロボ子パワー補給",
            "en": "⚡ Roboco Recharge",
        },
        "energy_kicker_i18n": {
            "zh": "⚡ 高性能電力補給",
            "ja": "⚡ ロボ子パワー補給",
            "en": "⚡ HIGH-SPEC RECHARGE",
        },
        "hero_slides": [
            {"src": "/assets/talent/roboco/hero-birthday-2026.jpg", "pos": "50% 14%", "url": "https://x.com/physics_dog/status/2058772351756734960"},
            {"src": "/assets/talent/roboco/hero-long-hair.jpg", "pos": "50% 14%", "url": "https://x.com/physics_dog/status/2040219044432027740"},
            {"src": "/assets/talent/roboco/hero-summer-2026.jpg", "pos": "50% 15%", "url": "https://x.com/physics_dog/status/2076525219263676451"},
            {"src": "/assets/talent/roboco/hero-new-outfit-2026.jpg", "pos": "50% 14%", "url": "https://x.com/physics_dog/status/2059989295738540210"},
            {"src": "/assets/talent/roboco/hero-summer-outfit.jpg", "pos": "50% 15%", "url": "https://x.com/physics_dog/status/1963328465064870305"},
            {"src": "/assets/talent/roboco/hero-ribbon-dress.jpg", "pos": "50% 12%", "url": "https://x.com/physics_dog/status/1991968885554495511"},
            {"src": "/assets/talent/roboco/hero-new-hair.jpg", "pos": "50% 14%", "url": "https://x.com/physics_dog/status/1938781288280006804"},
            {"src": "/assets/talent/roboco/hero-bunny.jpg", "pos": "50% 14%", "url": "https://x.com/physics_dog/status/1980311129781072217"},
        ],
        "illustrator": {
            "handle": "@physics_dog",
            "label": "@physics_dog",
            "url": "https://x.com/physics_dog",
        },
        "official_url": "https://hololive.hololivepro.com/talents/roboco-san/",
        "bio": "🤖はろーぼー！ホロライブ0期生の高性能ロボット「ロボ子さん」だよ✨ ゲーム・歌枠・雑談・ASMRまで、ろぼさーのみんなとゆるっと楽しく配信中！",
        "tagline": "🤖はろーぼー！ホロライブ0期生の高性能ロボット「ロボ子さん」だよ✨ ゲーム・歌枠・雑談・ASMRまで、ろぼさーのみんなとゆるっと楽しく配信中！",
        "theme": {
            "accent": "#c44d7e",
            "accent_soft": "#faedf3",
            "accent_deep": "#7b2a4d",
            "gold": "#6f86e6",
        },
        "youtube_url": "https://www.youtube.com/@Robocosan",
        "links": [
            {"id": "youtube", "label": "Roboco Ch. - ロボ子", "sub": "YouTube · @Robocosan", "avatar": "/assets/talent/roboco/avatar-yt.jpg", "url": "https://www.youtube.com/@Robocosan"},
            {"id": "twitter", "label": "ロボ子さん", "sub": "X 主帳 · @robocosan", "avatar": "/assets/talent/roboco/avatar-x-main.jpg", "url": "https://x.com/robocosan"},
            {"id": "twitter_sub", "label": "ろぼちゃん充電中⚡️", "sub": "X 小帳 · @maybe_robochan", "avatar": "/assets/talent/roboco/avatar-x-sub.jpg", "url": "https://x.com/maybe_robochan"},
        ],
        "avatar_url": "/assets/talent/roboco/avatar-yt.jpg",
        "unit_presets": [
            {"id": "gen0", "label": "0期生", "members": ["sora", "miko", "suisei", "azki"]},
            {"id": "debimeta", "label": "デビメタ（與常闇永遠）", "members": ["towa"]},
            {"id": "robofubu", "label": "ロボフブ（與白上吹雪）", "members": ["fubuki"]},
            {"id": "roboaki", "label": "ロボアキ（與亞綺）", "members": ["aki"]},
            {"id": "robochoco", "label": "ロボちょこ（與巧可）", "members": ["choco"]},
            {"id": "ayarobo", "label": "あやロボ（與百鬼）", "members": ["ayame"]},
            {"id": "okosama", "label": "お子様バッテリー（與水宮樞）", "members": ["su"]},
        ],
        "non_live_ids": {
            "original": [],
            "cover": [],
            "special": [],
            "shorts": [],
        },
        "featured_vod_ids": [
            "9uv6ihLUXtQ",  # 2026-08-02 生誕紀念深海 3D LIVE #ロボ子海底3Dライブ
            "BA-YWCSgkQo",  # 2025-05-23 爆誕2025 3D LIVE（はろーぼ飯店・新衣裝披露）
            "2ISrlJUE08A",  # 2023-05-23 爆誕2023 3D LIVE Glory Days
            "Lw3sBpkC3Rw",  # 2022-03-04 4週年 3D IDOL LIVE
            "Y69lP9a12ug",  # 2021-05-23 爆誕2021 3D LIVE
            "QA8KoMko9u8",  # 2021-03-20 3週年 3D 抒情 LIVE -Robot Memory-
        ],
        "announcements": [],
        "voice_packs": [],
    },
    "pekora": {
        "slug": "pekora",
        "channel_id": "UC1DCedRgGHBdm81E1llLhOQ",
        "name_zh": "兔田佩克拉",
        "nickname_zh": "兔田佩克拉",
        "name_jp": "兎田ぺこら",
        "name_en": "Usada Pekora",
        "generation": "hololive JP 3期生",
        "debut_date": "2019-07-17",
        "birthday": "01-12",
        "oshi_mark": "👯",
        "fan_name": "野兔",
        "greeting": "こんぺこ！",
        "zone_subtitle": "野兔同盟基地",
        "eyebrow_i18n": {
            "zh": "野兔同盟基地 · HOLOLIVE JP 3期生",
            "ja": "野うさぎ同盟アーカイブ · HOLOLIVE JP 3期生",
            "en": "NOUSAGI ARCHIVE · HOLOLIVE JP GEN 3",
        },
        "energy_btn_i18n": {
            "zh": "🥕 隨機來一支 peko",
            "ja": "🥕 ランダム配信ぺこ",
            "en": "🥕 Random Stream peko",
        },
        "energy_kicker_i18n": {
            "zh": "🥕 野兔隨機補給",
            "ja": "🥕 ぺこらランダム補給",
            "en": "🥕 PEKO RANDOM PICK",
        },
        "hero_slides": [],
        "official_url": "https://hololive.hololivepro.com/talents/usada-pekora/",
        "bio": "👯こんぺこ！こんぺこ！こんぺこー！ホロライブ3期生の兎田ぺこらぺこ！寂しがり屋なうさ耳の女の子。にんじんをこよなく愛し、いつでも食べられるように持ち歩いているぺこ！",
        "tagline": "👯こんぺこ！こんぺこ！こんぺこー！ホロライブ3期生の兎田ぺこらぺこ！寂しがり屋なうさ耳の女の子。にんじんをこよなく愛し、いつでも食べられるように持ち歩いているぺこ！",
        "theme": {
            "accent": "#2b88c9",
            "accent_soft": "#eaf5fd",
            "accent_deep": "#1b659e",
            "gold": "#eb7418",
        },
        "youtube_url": "https://www.youtube.com/@usadapekora",
        "links": [
            {"id": "youtube", "label": "Pekora Ch. 兎田ぺこら", "sub": "YouTube · @usadapekora", "avatar": "/assets/talent/pekora/avatar-yt.jpg", "url": "https://www.youtube.com/@usadapekora"},
            {"id": "twitter", "label": "兎田ぺこら👯‍♀️", "sub": "X · @usadapekora", "avatar": "/assets/talent/pekora/avatar-x-main.jpg", "url": "https://x.com/usadapekora"},
        ],
        "avatar_url": "/assets/talent/pekora/avatar-yt.jpg",
        "unit_presets": [
            {"id": "gen3", "label": "3期生（hololive Fantasy）", "members": ["marine", "noel", "flare"]},
            {"id": "pekomari", "label": "兔船（ぺこマリ）", "members": ["marine"]},
            {"id": "pekovivi", "label": "ぺこヴィヴィ（與薇薇）", "members": ["vivi"]},
            {"id": "pekomiko", "label": "pekomiko（與咪口）", "members": ["miko"]},
            {"id": "pekomoona", "label": "兔月（ぺこムーナ）", "members": ["moona"]},
            {"id": "pekosuba", "label": "兔鴨（ぺこスバ）", "members": ["subaru"]},
            {"id": "pekokoyo", "label": "ぺここよ（與可佑理）", "members": ["koyori"]},
        ],
        "non_live_ids": {
            "original": [],
            "cover": [],
            "special": [],
            "shorts": [],
        },
        "featured_vod_ids": [
            "WJWg8kGKoP0",  # 出道七週年紀念 3D 演唱會
            "L2y7a_zMi20",  # 感謝 3D 演唱會
            "RhUrYtAWENI",  # 首場個人演唱會（有明體育館）免費搶先看
            "1J1JG99KKCk",  # 24 小時馬拉松壓軸特別 3D 演唱會
            "jgoJuJiWtf4",  # 生誕祭 3D 演唱會＆新服裝披露
            "Di8D8BvZZp0",  # 三週年夏日派對 3D 演唱會
            "D9mQf56453I",  # 百萬訂閱紀念回
            "i8gf-tM13ao",  # 初配信
        ],
        "program_tab_rules": [
            {
                "id": "pekomama",
                "kind": "custom",
                "label": "💖 兔媽（ぺこらマミー）",
                "exclude_categories": ["game"],
                "include_re": r"(マミー|ペコマミー|ママライブ|兔媽|佩可媽|兔田媽咪)",
                "exclude_re": r"(スナック兎田|媽媽桑|ママにゲーム隠された|賭けた)",
                "include_ids": ["IW2t52ps27s"],
            },
            {
                "id": "event",
                "kind": "event",
                "label": "🎉 企劃＆紀念",
                "exclude_re": r"(同時視聴|同時視聽|watchalong)",
                "keep_re": r"(競馬|賽馬|有馬記念|有馬紀念|ジャパンカップ|日本盃|ダービー|日本德比|菊花賞|天皇賞|宝塚記念|寶塚紀念|皐月賞|オークス)",
                "sub_filters": [
                    {"id": "cook_irl", "label": "🍳 料理・實拍・開箱", "include_re": r"(料理|食堂|下廚|烘焙|實拍|実写|鋼普拉|ガンプラ|組裝|開箱|抽卡|一番賞|クッキング)"},
                    {"id": "keiba", "label": "🏇 競馬・有馬記念", "include_re": r"(競馬|賽馬|有馬記念|有馬紀念|ジャパンカップ|日本盃|ダービー|日本德比|菊花賞|天皇賞|宝塚記念|寶塚紀念|皐月賞|オークス)"},
                    {"id": "totsu", "label": "📞 凸待企劃", "include_re": r"(凸待|逆凸)"},
                    {"id": "major", "label": "⏱️ 24小時＆大型紀念", "include_re": r"(24時間|24小時|二十四小時|週年|周年|生日|生誕|百萬|兩百萬|演唱會|3D\s*LIVE|新衣裝|新衣装|初配信|重大告知|重大發表)"},
                ],
            },
            {
                "id": "watchalong",
                "kind": "custom",
                "label": "🎬 同時視聽",
                "include_re": r"(同時視聴|同時視聽|watchalong)",
            },
            {"id": "zatsudan", "kind": "zatsudan", "label": "💬 雜談"},
            {"id": "collab", "kind": "collab", "label": "🤝 多人連動"},
        ],
        "announcements": [],
        "voice_packs": [],
    },
}

# Canonical game normalization rules: (id, display_name_zh, genre, regex_patterns)
GAME_RULES: list[tuple[str, str, str, list[str]]] = [
    ("valorant", "VALORANT 特戰英豪", "fps", [r"valorant", r"ヴァロ", r"ハルヴァロ", r"v最", r"ちねる", r"おにべろす", r"vcr\s*val"]),
    ("apex", "Apex Legends", "fps", [r"\bapex\b", r"エーペックス", r"えぺ"]),
    ("minecraft", "Minecraft", "sandbox", [r"minecraft", r"マイクラ", r"ホロ鯖", r"新ホロ鯖", r"マインクラフト", r"ホロクラ"]),
    ("vcr-rust", "VCR RUST / RUST", "survival", [r"\brust\b", r"vcr\s*rust", r"ラスト"]),
    ("mario-kart", "瑪利歐賽車 8DX / 世界", "nintendo", [r"マリオカート", r"マリカ", r"ホロお正月cup", r"ホロ年末cup"]),
    ("splatoon", "漆彈大作戰 Splatoon", "nintendo", [r"スプラトゥーン", r"スプラ2", r"スプラ3", r"スプラ"]),
    ("monster-hunter", "魔物獵人 Monster Hunter", "action", [r"monster\s*hunter", r"モンハン", r"モンスターハンター", r"mhrise", r"mhサンブレイク", r"ワイルズ"]),
    ("fall-guys", "Fall Guys 糖豆人", "party", [r"fall\s*guys", r"フォールガイズ"]),
    ("among-us", "Among Us", "party", [r"among\s*us", r"アモアス", r"あもんぐあす"]),
    ("resident-evil", "惡靈古堡 Resident Evil", "horror", [r"バイオハザード", r"バイオ\d", r"resident\s*evil", r"レクイエム"]),
    ("papers-please", "Papers, Please", "indie", [r"papers,?\s*please"]),
    ("repo", "R.E.P.O.", "horror", [r"r\.e\.p\.o", r"\brepo\b"]),
    ("lethal-company", "Lethal Company", "horror", [r"lethal\s*company"]),
    ("phasmophobia", "恐鬼症 Phasmophobia", "horror", [r"phasmophobia", r"ファズモフォビア"]),
    ("dead-by-daylight", "黎明死線 Dead by Daylight", "horror", [r"dead\s*by\s*daylight", r"\bdbd\b", r"デッドバイ"]),
    ("fast-food-sim", "Fast Food Simulator", "indie", [r"fast\s*food\s*simulator"]),
    ("dave-the-diver", "潛水員戴夫 DAVE THE DIVER", "indie", [r"dave\s*the\s*diver", r"デイヴ"]),
    ("street-fighter-6", "快打旋風 6 Street Fighter 6", "action", [r"スト6", r"スト６", r"street\s*fighter"]),
    ("pokemon", "寶可夢 Pokémon", "nintendo", [r"ポケモン", r"pokemon", r"ポケポケ", r"ぽこ\s*あ\s*ポケモン"]),
    ("animal-crossing", "集合啦！動物森友會", "nintendo", [r"あつまれどうぶつの森", r"あつ森", r"どうぶつの森"]),
    ("mario-tennis", "瑪利歐網球", "nintendo", [r"マリオテニス"]),
    ("mario-party", "瑪利歐派對", "party", [r"マリオパーティ", r"マリパ"]),
    ("super-mario", "超級瑪利歐系列", "nintendo", [r"マリオメーカー", r"マリオワンダー", r"ペーパーマリオ", r"スーパーマリオ", r"ルイージマンション"]),
    ("zelda", "薩爾達傳說", "nintendo", [r"ゼルダ", r"ティアキン", r"ブレワイ"]),
    ("palworld", "幻獸帕魯 Palworld", "survival", [r"palworld", r"パルワールド"]),
    ("7dtd", "7 Days to Die", "survival", [r"7dtd", r"7\s*days\s*to\s*die"]),
    ("mahjong", "雀魂／麻將", "party", [r"雀魂", r"麻雀", r"ホロじゃん"]),
    ("overwatch", "鬥陣特攻 Overwatch", "fps", [r"overwatch", r"オーバーウォッチ", r"\bow2?\b"]),
    ("pubg", "PUBG", "fps", [r"pubg"]),
    ("sekiro", "隻狼 SEKIRO", "action", [r"sekiro", r"隻狼"]),
    ("elden-ring", "艾爾登法環 Elden Ring", "action", [r"elden\s*ring", r"エルデンリング"]),
    ("dark-souls", "黑暗靈魂 Dark Souls", "action", [r"dark\s*souls", r"ダークソウル"]),
    ("genshin", "原神 Genshin Impact", "action", [r"原神", r"genshin"]),
    ("honkai-star-rail", "崩壞：星穹鐵道", "action", [r"崩壊：スターレイル", r"スターレイル"]),
    ("momotetsu", "桃太郎電鐵", "party", [r"桃鉄", r"桃太郎電鉄"]),
    ("asobi-51", "世界遊戲大全 51", "party", [r"アソビ大全", r"世界のアソビ"]),
    ("suika", "西瓜遊戲", "indie", [r"スイカゲーム"]),
    ("exit-8", "8號出口／8號月台", "horror", [r"8番出口", r"８番出口", r"8番のりば"]),
    ("chillas-art", "Chilla's Art 恐怖系列", "horror", [r"閉店事件", r"夜間警備", r"パラソーシャル", r"誘拐事件", r"事故物件", r"新幹線0号", r"ヒトカラ", r"幽霊列車", r"終焉介護"]),
    ("kuukiyomi", "閱讀空氣系列", "indie", [r"空気読み"]),
    ("kanji-de-go", "漢字でGO!", "indie", [r"漢字でgo"]),
    ("getting-over-it", "壺男 Getting Over It", "indie", [r"壺おじ", r"getting\s*over\s*it"]),
    ("ark", "ARK 方舟", "survival", [r"\bark\b", r"ホロark"]),
    ("gta", "GTA / ホロGTA", "sandbox", [r"\bgta\b", r"ホロgta", r"vcr\s*gta"]),
    ("smash-bros", "任天堂明星大亂鬥", "nintendo", [r"スマブラ"]),
    ("ring-fit", "健身環大冒險", "nintendo", [r"リングフィット"]),
    ("tetris", "俄羅斯方塊 Tetris", "party", [r"テトリス", r"tetris"]),
    ("project-winter", "雪山狼人殺 Project Winter", "party", [r"project\s*winter", r"雪山人狼"]),
    ("goose-goose-duck", "鵝鴨殺 Goose Goose Duck", "party", [r"goose\s*goose\s*duck"]),
    ("content-warning", "Content Warning", "horror", [r"content\s*warning"]),
    ("holocure", "HoloCure", "indie", [r"holocure", r"ホロキュア"]),
    ("cursed-companions", "Cursed Companions", "horror", [r"cursed\s*companions"]),
    ("mimesis", "MIMESIS", "horror", [r"\bmimesis\b"]),
    ("school-666", "School 666", "horror", [r"school\s*666"]),
    ("overcooked", "胡鬧廚房 Overcooked", "party", [r"overcooked", r"オーバークック"]),
    ("unrailed", "Unrailed!", "party", [r"unrailed"]),
    ("human-fall-flat", "人類一敗塗地", "party", [r"ヒューマンフォールフラット", r"human\s*fall\s*flat"]),
    ("pico-park", "PICO PARK", "party", [r"pico\s*park"]),
    ("undertale", "Undertale", "indie", [r"undertale", r"アンダーテール"]),
    ("omori", "OMORI", "indie", [r"\bomori\b"]),
    ("stardew-valley", "星露谷物語", "indie", [r"stardew", r"スターデュー"]),
    ("solo-leveling", "我獨自升級 KARMA", "action", [r"俺だけレベルアップ"]),
    ("seven-deadly-sins", "七大罪 Origin", "action", [r"七つの大罪：origin", r"七つの大罪.*origin"]),
    ("bits-and-bops", "Bits & Bops", "indie", [r"bits\s*&\s*bops"]),
    ("hologuard", "HoloGuard", "indie", [r"hologuard"]),
    ("bombanana", "BOMBANANA!", "party", [r"bombanana"]),
    ("buckshot-roulette", "惡魔輪盤 Buckshot Roulette", "horror", [r"buckshot\s*roulette"]),
    ("liars-bar", "Liar's Bar", "party", [r"liar'?s\s*bar"]),
    ("supermarket-sim", "Supermarket Simulator", "indie", [r"supermarket\s*simulator"]),
    ("shadowverse", "闇影詩章 Shadowverse", "indie", [r"シャドバ", r"shadowverse"]),
    ("uno", "UNO", "party", [r"\buno\b"]),
    ("monopoly", "大富翁／人生遊戲", "party", [r"人生ゲーム", r"モノポリー"]),
    ("tricky-towers", "Tricky Towers", "party", [r"tricky\s*towers"]),
    ("devour", "DEVOUR", "horror", [r"\bdevour\b"]),
    ("pacify", "Pacify", "horror", [r"\bpacify\b"]),
    ("outlast", "絕命精神病院 Outlast", "horror", [r"outlast", r"アウトラスト"]),
    ("little-nightmares", "小小夢魘 Little Nightmares", "horror", [r"リトルナイトメア", r"little\s*nightmares"]),
    ("ib", "Ib 恐怖美術館", "horror", [r"【\s*ib\s*】", r"\bib\b.*美術館"]),
    ("ao-oni", "青鬼", "horror", [r"青鬼"]),
    ("poppy-playtime", "Poppy Playtime", "horror", [r"poppy\s*playtime"]),
    ("amnesia", "失憶症 Amnesia", "horror", [r"amnesia"]),
    ("visage", "Visage", "horror", [r"\bvisage\b"]),
    ("in-silence", "In Silence", "horror", [r"in\s*silence"]),
    ("unturned", "Unturned", "survival", [r"unturned"]),
    ("minecraft-dungeons", "Minecraft Dungeons", "action", [r"マイクラダンジョン", r"minecraft\s*dungeons"]),
    ("mortal-kombat", "Mortal Kombat", "action", [r"mortal\s*kombat"]),
    ("jump-king", "Jump King", "indie", [r"jump\s*king", r"ジャンプキング"]),
    ("only-up", "Only Up!", "indie", [r"only\s*up"]),
    ("chained-together", "Chained Together", "party", [r"chained\s*together"]),
    ("gartic-phone", "Gartic Phone 傳話繪畫", "party", [r"gartic\s*phone", r"ガーティック"]),
    ("codenames", "機密代號 Codenames", "party", [r"コードネーム", r"codenames"]),
    ("word-wolf", "文字狼人殺", "party", [r"ワードウルフ"]),
    ("puyo-puyo", "魔法氣泡", "party", [r"ぷよぷよ"]),
    ("clubhouse", "桌遊／猜謎派對", "party", [r"クイズ", r"ビンゴ", r"お絵描き", r"伝言ゲーム"]),
    ("horrors-misc", "恐怖靈異實況精選", "horror", [r"ホラゲ", r"ホラー", r"心霊", r"怪異", r"呪", r"恐怖", r"肝試し", r"幽霊"]),
]

# Collab roster detection: (id, display_zh, patterns)
COLLAB_MEMBERS: list[tuple[str, str, list[str]]] = [
    ("subaru", "大空昴", [r"スバル", r"大空", r"すばる", r"fams", r"2期生", r"二期生"]),
    ("mio", "大神澪", [r"ミオ", r"大神", r"みお", r"fams", r"あやみお", r"みおあや"]),
    ("fubuki", "白上吹雪", [r"フブキ", r"白上", r"ふぶき", r"fams", r"フブあや"]),
    ("shion", "紫咲詩音", [r"シオン", r"紫咲", r"しおん", r"卍組", r"あやシオン", r"2期生", r"二期生"]),
    ("aqua", "湊阿庫婭", [r"あくあ", r"湊", r"アクア", r"卍組", r"2期生", r"二期生"]),
    ("choco", "癒月巧可", [r"ちょこ", r"癒月", r"チョコ", r"2期生", r"二期生"]),
    ("okayu", "貓又小粥", [r"おかゆ", r"猫又", r"okfams"]),
    ("korone", "戌神沁音", [r"ころね", r"戌神", r"okfams"]),
    ("roboco", "蘿蔔子", [r"ロボ子", r"あやロボ", r"ろぼこ"]),
    ("miko", "櫻巫女", [r"みこ", r"さくらみこ", r"みこち", r"あやみこ"]),
    ("suisei", "星街彗星", [r"すいせい", r"星街", r"すいちゃん"]),
    ("sora", "時乃空", [r"ときのそら", r"そらちゃん", r"そら先輩"]),
    ("azki", "AZKi", [r"\bazki\b", r"あずきち"]),
    ("matsuri", "夏色祭", [r"まつり", r"夏色"]),
    ("haato", "赤井心", [r"はあと", r"はあちゃま", r"赤井"]),
    ("aki", "亞綺·羅森塔爾", [r"アキロゼ", r"アキ・ローゼンタール"]),
    ("pekora", "兔田佩克拉", [r"ぺこら", r"兎田", r"うさおに"]),
    ("marine", "寶鐘瑪琳", [r"マリン", r"宝鐘", r"船長"]),
    ("flare", "不知火芙蕾雅", [r"フレア", r"不知火"]),
    ("noel", "白銀諾艾爾", [r"ノエル", r"白銀", r"団長"]),
    ("kanata", "天音彼方", [r"かなた", r"天音"]),
    ("watame", "角卷綿芽", [r"わため", r"角巻"]),
    ("towa", "常闇永遠", [r"トワ", r"常闇"]),
    ("luna", "姬森璐娜", [r"ルーナ", r"姫森"]),
    ("lamy", "雪花菈米", [r"ラミィ", r"雪花"]),
    ("nene", "桃鈴音音", [r"ねね", r"桃鈴"]),
    ("botan", "獅白牡丹", [r"ぼたん", r"獅白", r"ししろん"]),
    ("polka", "尾丸波爾卡", [r"ポルカ", r"尾丸"]),
    ("laplus", "拉普拉斯", [r"ラプラス", r"ラプ様"]),
    ("lui", "鷹嶺露依", [r"鷹嶺", r"ルイ姉", r"ルイちゃん", r"ルイさん", r"おにかん"]),
    ("koyori", "博衣小夜璃", [r"こより", r"博衣"]),
    ("chloe", "沙花叉克蘿耶", [r"クロヱ", r"沙花叉"]),
    ("iroha", "風真伊呂波", [r"いろは", r"風真", r"ござる", r"あやいろ"]),
    ("ao", "火威青", [r"火威青", r"青くん"]),
    ("kanade", "音乃瀨奏", [r"音乃瀬", r"奏ちゃん", r"かなで"]),
    ("ririka", "一條莉莉華", [r"莉々華", r"一条莉々華"]),
    ("raden", "儒烏風亭螺鈿", [r"らでん", r"螺鈿"]),
    ("hajime", "轟一", [r"轟はじめ", r"はじめちゃん", r"ばんちょー"]),
    ("vivi", "綺綺羅羅薇薇", [r"ヴィヴィ", r"綺々羅々"]),
    ("riona", "響咲莉歐娜", [r"リオナ", r"響咲"]),
    ("niko", "虎金妃笑虎", [r"笑虎", r"虎金妃"]),
    ("su", "水宮樞", [r"水宮枢"]),
    ("rushia", "潤羽露西婭", [r"るしあ", r"潤羽"]),
    ("coco", "桐生可可", [r"ココ", r"桐生"]),
    ("mel", "夜空梅露", [r"メル", r"夜空"]),
    ("kagura_nana", "神樂七奈", [r"かぐらなな", r"神楽なな", r"母上"]),
    ("calli", "森美聲", [r"カリオペ", r"calli"]),
    ("kiara", "小鳥遊琪亞拉", [r"キアラ", r"kiara"]),
    ("ina", "一伊那爾棲", [r"イナニス", r"ina"]),
    ("gura", "噶嗚·古拉", [r"ぐら", r"gura"]),
    ("ame", "華生·艾米莉亞", [r"アメリア", r"ame"]),
    ("irys", "IRyS", [r"irys"]),
    ("kronii", "奧羅·克洛尼", [r"クロニー", r"kronii"]),
    ("mumei", "七詩無銘", [r"ムメイ", r"mumei"]),
    ("baelz", "哈庫斯·貝爾茲", [r"ベールズ", r"baelz", r"bae"]),
    ("ollie", "克蕾西·奧莉", [r"オリー", r"ollie"]),
    ("moona", "暮娜·星諾瓦", [r"ムーナ", r"moona"]),
    ("risu", "阿芸妲·莉絲", [r"リス", r"risu"]),
    ("reine", "帕沃莉亞·蕾內", [r"レイネ", r"reine"]),
    ("zeta", "維斯蒂亞·澤塔", [r"ゼータ", r"zeta"]),
    ("kaela", "卡埃拉·科瓦爾斯基亞", [r"カエラ", r"kaela"]),
    ("kobo", "可波·卡娜埃露", [r"こぼ", r"kobo"]),
    ("chihaya", "輪堂千速", [r"輪堂千速", r"千速ちゃん"]),
    ("ayame", "百鬼綾目", [r"あやめ", r"百鬼", r"お嬢", r"あやロボ"]),
    ("bae", "哈庫斯·貝爾茲", [r"ベールズ", r"baelz", r"\bbae\b"]),
    ("cecilia", "塞西莉亞", [r"セシリア", r"cecilia"]),
    ("fauna", "塞蕾絲·法娜", [r"ファウナ", r"fauna"]),
    ("iofi", "艾拉妮·伊歐菲芙婷", [r"イオフィ", r"iofi"]),
    ("anya", "阿妮婭·梅爾菲莎", [r"アーニャ", r"anya"]),
    ("shiori", "詩織·諾維拉", [r"シオリ", r"shiori"]),
    ("bijou", "古石碧珠", [r"ビジュー", r"bijou"]),
    ("nerissa", "納瑞莎·雷文克羅夫特", [r"ネリッサ", r"nerissa"]),
    ("fuwamoco", "FUWAMOCO", [r"フワモコ", r"fuwamoco"]),
    ("elizabeth", "伊麗莎白·蘿絲", [r"エリザベス", r"elizabeth"]),
    ("gigi", "吉吉·穆林", [r"ジジ", r"gigi"]),
    ("raora", "拉歐拉·潘泰拉", [r"ラオーラ", r"raora"]),
]

CURATED_GAME_ALIASES: dict[str, str] = {
    "rust": "vcr-rust",
    "apex-legends": "apex",
    "dbd": "dead-by-daylight",
    "splatoon-2": "splatoon",
    "splatoon-3": "splatoon",
    "mario-kart-8": "mario-kart",
    "mario-kart-8-deluxe": "mario-kart",
    "mario-kart-world": "mario-kart",
    "pokemon-sv": "pokemon",
    "pokemon-unite": "pokemon",
    "pokemon-legends": "pokemon",
    "monster-hunter-rise": "monster-hunter",
    "monster-hunter-wilds": "monster-hunter",
    "monster-hunter-world": "monster-hunter",
    "ark-survival-evolved": "ark",
    "ark-survival-ascended": "ark",
}

CANONICAL_GAME_DISPLAY: dict[str, tuple[str, str]] = {
    gid: (name, genre) for gid, name, genre, _ in GAME_RULES
}
CANONICAL_GAME_DISPLAY.update({
    "fortnite": ("Fortnite 要塞英雄", "fps"),
    "hololive-dreams": ("hololive Dreams（ホロドリ）", "other"),
    "holo-jong": ("hololive 麻將 -ホロじゃん-", "party"),
    "geoguessr": ("GeoGuessr", "other"),
    "uma-musume": ("賽馬娘 Pretty Derby", "other"),
    "arc-raiders": ("ARC Raiders", "fps"),
    "feign": ("FEIGN 笨蛋狼人殺", "party"),
})

# Strict canonical sub_tag normalization (keeps filter pills clean & consistent across ALL talents)
ZATSUDAN_TAG_RULES: list[tuple[str, str]] = [
    ("ASMR／助眠", r"asmr|助眠|掏耳|雙耳|低語|耳語|耳邊|陪睡|心跳|失眠|鼻音"),
    ("朝活", r"朝活|早安|早餐|星期一|週一|早起|喚醒早晨"),
    ("料理／開箱", r"料理|下廚|自炊|手做|手作|烘焙|露手|開箱|卡牌|一番賞|禮物|實拍|攝影會|自拍|丼飯|義大利麵|漢堡排|煎餅|吉拿棒|甜點製作|甜點實作|史萊姆"),
    ("吃播／晩酌", r"吃播|吃飯|美食|晩酌|晚酌|微醺|下酒|零食|下午茶|激辛|晚餐|甜點分享|聚餐|流水素麵|章魚燒|養生餐飲|pocky"),
    ("貓咪日常", r"貓|寵物|恰恰|伊芙|可洛莫|哈比|吉魯|嗚醬"),
    ("家族趣事", r"家族|家人|母上"),
    ("慶祝回顧", r"慶祝|回顧|感想|幕後|後談|週年|周年|生日|新年|元旦|聖誕|年末|忘年會|百萬|十萬|里程碑|告知|發表|紀念|情人節|七夕|黃金週"),
    ("工商／企劃", r"工商|企劃|連動|對談|英文|duolingo|繪圖|貼圖|棉花糖|問答|諮詢|同時視聽|同看|3d全身|3d連動|測驗|占卜|彩券|樂透|挑戰|教學|會議|方言|台詞|推活|房間鑑賞|桌面|模型|衣裝|造型|投稿|募集|徵集"),
]

SINGING_TAG_RULES: list[tuple[str, str]] = [
    ("耐久／接力", r"耐久|接力|リレー|萬人|万人|衝刺"),
    ("3D LIVE／紀念", r"3d\s*live|3dライブ|3d.*演唱|生誕祭|爆誕|週年|周年|anniv|birthday\s*live|生誕ライブ|紀念live|記念ライブ"),
]

EVENT_TAG_RULES: list[tuple[str, str]] = [
    ("同時視聽", r"同時視聽|同時視聴|鑑賞|同看|watchalong"),
    ("生日／週年", r"生日|生誕|爆誕|週年|周年|anniv|birthday|倒數|カウントダウン"),
    ("新衣裝／3D", r"新衣裝|新衣装|新髮型|新髪型|3dお披露目|3d披露|3d化|新3d|衣裝披露|衣装披露|新造型"),
    ("凸待", r"凸待|逆凸|リア凸|電話"),
]

GAME_TAG_RULES: list[tuple[str, str]] = [
    ("大賽／活動", r"大賽|大會|杯|盃|cup|聯賽|リーグ|活動|祭|運動會|賽事"),
    ("多人連動", r"連動|多人|雙人|三人|四人|合作|對決|對戰|聯機|參加型|觀眾場"),
    ("初見", r"初見|首次|試玩"),
]


def normalize_sub_tags(category: str, raw_tags: list[str], title: str = "") -> list[str]:
    joined = " ".join(str(x or "") for x in raw_tags)
    title_clean = re.sub(r"ホロライブ|hololive", "", str(title or ""), flags=re.I)
    out: list[str] = []

    if category == "zatsudan":
        # Preserve exact canonical tags if already canonical
        canonical_set = {"日常閒聊", "朝活", "ASMR／助眠", "吃播／晩酌", "料理／開箱", "慶祝回顧", "工商／企劃", "貓咪日常", "家族趣事"}
        for rt in raw_tags:
            if rt in canonical_set and rt not in out:
                out.append(rt)
        for label, pat in ZATSUDAN_TAG_RULES:
            if re.search(pat, joined, re.I) and label not in out:
                out.append(label)
        if not out:
            out.append("日常閒聊")
        return out[:2]

    if category == "singing":
        for label, pat in SINGING_TAG_RULES:
            if re.search(pat, joined + " " + title_clean, re.I) and label not in out:
                out.append(label)
        if not out:
            out.append("一般歌回")
        return out[:2]

    if category == "event":
        for label, pat in EVENT_TAG_RULES:
            if re.search(pat, joined + " " + title_clean, re.I) and label not in out:
                out.append(label)
        if not out:
            out.append("特別企劃")
        return out[:2]

    if category == "game":
        for label, pat in GAME_TAG_RULES:
            if re.search(pat, joined, re.I) and label not in out:
                out.append(label)
        if not out:
            out.append("單人實況")
        return out[:2]

    return [str(x).strip() for x in raw_tags if str(x).strip()][:2]


def auto_pick_featured_lives(vods: list[dict[str, Any]], limit: int = 6) -> list[str]:
    """Automatically pick up to `limit` latest Birthday/Anniversary 3D LIVE VODs."""
    import unicodedata

    scored: list[tuple[int, str, str]] = []
    for v in vods:
        if v.get("duration", 0) < 1200:
            continue
        t = unicodedata.normalize("NFKC", v.get("title") or "").replace("ホロライブ", "")
        if re.search(r"振り返り|カウントダウン|countdown|凸待ち|同時視聴|感想会|裏トーク", t, re.I):
            continue
        is_3d_live = bool(re.search(r"3d\s*live|3dライブ|idol\s*live|3d.*ライブ|バラードオンリーライブ|生誕ライブ|記念live|記念ライブ|anniversary\s*live|birthday.*live|new\s*3d\s*costume", t, re.I))
        is_bd_anniv = bool(re.search(r"生誕|爆誕|誕生|周年|週年|birthday|anniv", t, re.I))
        if is_3d_live and is_bd_anniv:
            scored.append((3, v.get("date", ""), v["id"]))
        elif is_3d_live:
            scored.append((2, v.get("date", ""), v["id"]))
        elif is_bd_anniv and v.get("category") == "singing" and v.get("is_milestone"):
            scored.append((1, v.get("date", ""), v["id"]))
    scored.sort(key=lambda x: (x[0], x[1]), reverse=True)
    return [vid for _, _, vid in scored[:limit]]


def parse_iso_duration(dur: str | None) -> int:
    if not dur:
        return 0
    m = re.match(r"PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?", str(dur))
    if not m:
        return 0
    return int(m.group(1) or 0) * 3600 + int(m.group(2) or 0) * 60 + int(m.group(3) or 0)


def detect_game(title: str, desc: str) -> tuple[str | None, str | None, str | None]:
    tl = title.lower()
    # First check title strongly
    for gid, gname, genre, patterns in GAME_RULES:
        for pat in patterns:
            if re.search(pat, tl, re.IGNORECASE):
                return gid, gname, genre
    # Fallback: check bracket tag if it looks like a standalone game title
    # Exclude non-game brackets
    non_game_words = [
        "雑談", "歌枠", "歌ってみ", "生放送", "晩酌", "朝活", "スパチャ", "おはなし",
        "同時視聴", "カウントダウン", "節分", "謹賀新年", "あけおめ", "新衣装", "お披露目",
        "周年", "生誕祭", "誕生日", "記念", "凸待ち", "告知", "振り返り", "食レポ",
        "視聴者参加型", "百鬼あやめ", "ホロライブ", "視点", "アニメmv", "3d", "３d",
        "live", "ライブ", "クリスマス", "ハロウィン", "バレンタイン", "コラボ", "オフコラボ",
        "実食", "開封", "案件", "ブレインスリープ", "三ツ星ファーム", "カプとれ", "コラボカフェ",
    ]
    brackets = re.findall(r"【([^】]{2,36})】", title)
    for b in brackets:
        bl = b.strip()
        if any(w in bl.lower() for w in non_game_words):
            continue
        if bl.startswith("#") or bl.startswith("＃"):
            continue
        # If it's a clean English/Katakana/Kanji game title in brackets
        slug = re.sub(r"[^a-z0-9]+", "-", bl.lower()).strip("-")
        if not slug:
            slug = f"game-{abs(hash(bl)) % 100000}"
        return slug, bl, "other"
    return None, None, None


def detect_collabs(title: str, desc: str) -> list[str]:
    text = f"{title}\n{(desc or '')[:600]}"
    found = []
    for mid, _label, patterns in COLLAB_MEMBERS:
        for pat in patterns:
            if re.search(pat, text, re.IGNORECASE):
                found.append(mid)
                break
    return found


def classify_vod(title: str, desc: str, has_music_tracks: bool) -> dict[str, Any]:
    tl = title.lower()
    is_singing = bool(
        has_music_tracks
        or re.search(r"歌枠|歌う|カラオケ|歌リレー|歌回|3d\s*live|３dライブ|生誕祭.*live|周年.*live|ミニライブ", tl)
    )
    is_milestone = bool(
        re.search(
            r"周年|生誕祭|誕生日|カウントダウン|新衣装|お披露目|3d|３d|100万人|50万人|記念|初配信|デビュー|凸待ち|重大告知|告知",
            tl,
        )
    )
    is_watchalong = bool(re.search(r"同時視聴|鑑賞会", tl))
    is_zatsudan = bool(
        re.search(
            r"雑談|おはなし|お話|朝活|晩酌|スパチャ|振り返り|あけおめ|謹賀新年|節分|実食|食レポ|三ツ星|ブレインスリープ|カプとれ|開封|質問|マシュマロ|ただいま|おかえり",
            tl,
        )
    )

    game_id, game_name, game_genre = detect_game(title, desc)

    # Primary category priority
    if is_singing and not game_id:
        category = "singing"
    elif is_watchalong and not game_id:
        category = "event"
    elif game_id and not (is_singing or is_watchalong):
        category = "game"
    elif is_milestone and not game_id:
        category = "event"
    elif is_zatsudan:
        category = "zatsudan"
    elif is_singing:
        category = "singing"
    elif game_id:
        category = "game"
    else:
        # Default fallback for pure 生放送 / unclassified talk streams
        category = "zatsudan"

    sub_tags: list[str] = []
    if category == "zatsudan":
        if re.search(r"猫|ねこ|ジル|うーちゃん|うー", title + (desc or "")[:300]):
            sub_tags.append("貓咪日常")
        if re.search(r"晩酌|お酒|飲み|実食|食レポ|三ツ星|食べ", tl):
            sub_tags.append("吃播／晩酌")
        if re.search(r"朝活|おはよう", tl):
            sub_tags.append("朝活")
        if re.search(r"スパチャ|記念|振り返り|周年|生誕|あけおめ|謹賀新年|節分", tl):
            sub_tags.append("慶祝回顧")
        if re.search(r"三ツ星|ブレインスリープ|カプとれ|案件|pr", tl):
            sub_tags.append("工商／企劃")
        if not sub_tags:
            sub_tags.append("日常閒聊")
    elif category == "singing":
        if re.search(r"3d|３d|live|ライブ|生誕祭|周年", tl):
            sub_tags.append("3D LIVE／紀念")
        elif re.search(r"耐久|万人|リレー", tl):
            sub_tags.append("耐久／接力")
        else:
            sub_tags.append("一般歌回")
    elif category == "event":
        if is_watchalong:
            sub_tags.append("同時視聽")
        if re.search(r"新衣装|お披露目|3d|３d", tl):
            sub_tags.append("新衣裝／3D")
        if re.search(r"周年|生誕祭|誕生日|カウントダウン", tl):
            sub_tags.append("生日／週年")
        if re.search(r"凸待ち", tl):
            sub_tags.append("凸待")
        if not sub_tags:
            sub_tags.append("特別企劃")

    collabs = detect_collabs(title, desc)

    return {
        "category": category,
        "sub_tags": sub_tags,
        "game_id": game_id if category == "game" else None,
        "game_name": game_name if category == "game" else None,
        "game_genre": game_genre if category == "game" else None,
        "is_milestone": is_milestone,
        "is_singing": is_singing,
        "collabs": collabs,
    }


def load_music_tracks(music_dir: Path, video_id: str) -> list[dict[str, Any]]:
    p = music_dir / f"{video_id}.json"
    if not p.exists():
        return []
    try:
        data = json.loads(p.read_text(encoding="utf-8"))
    except Exception:
        return []
    tracks = []
    for t in data.get("tracks", []):
        title = str(t.get("title_canonical") or t.get("title_raw") or t.get("title") or "").strip()
        if not title:
            continue
        start_s = int(t.get("start_seconds") or t.get("start_sec") or t.get("start") or 0)
        artist = str(t.get("original_artist") or t.get("artist") or "").strip()
        tracks.append({"t": start_s, "title": title, "artist": artist})
    return tracks


def _to_base36(n: int) -> str:
    chars = "0123456789abcdefghijklmnopqrstuvwxyz"
    if n <= 0:
        return "0"
    out = []
    while n:
        n, r = divmod(n, 36)
        out.append(chars[r])
    return "".join(reversed(out))


def encode_compact_window(video_id: str, actual_start: str | None, actual_end: str | None) -> str | None:
    if not actual_start or not actual_end:
        return None
    try:
        st = int(datetime.fromisoformat(str(actual_start).replace("Z", "+00:00")).timestamp())
        en = int(datetime.fromisoformat(str(actual_end).replace("Z", "+00:00")).timestamp())
    except Exception:
        return None
    if en <= st:
        return None
    return f"{video_id}.{_to_base36(st)}.{_to_base36(max(1, en - st))}"


def load_curated_overrides(curated_dir: Path | None) -> dict[str, dict[str, Any]]:
    if not curated_dir or not curated_dir.exists():
        return {}
    overrides: dict[str, dict[str, Any]] = {}
    for p in sorted(curated_dir.glob("*.json")):
        try:
            data = json.loads(p.read_text(encoding="utf-8"))
        except Exception as exc:
            print(f"[warn] Skipping unreadable curated file {p.name}: {exc}")
            continue
        items = data.get("items", data) if isinstance(data, dict) else data
        if not isinstance(items, list):
            continue
        for item in items:
            if not isinstance(item, dict) or not item.get("video_id"):
                continue
            overrides[str(item["video_id"])] = item
    return overrides


def resolve_talent_config(talent_key: str, curated_dir: Path | None = None) -> dict[str, Any]:
    if talent_key in TALENT_CONFIGS:
        return TALENT_CONFIGS[talent_key]
    # Dynamic resolution from curated/<slug>/talent_config.json or oshi-registry-all-68.json + ZONE_BLUEPRINT.json
    search_dirs: list[Path] = []
    if curated_dir is not None:
        search_dirs.append(curated_dir)
    search_dirs.append(DEFAULT_TALENT_STATIC_DIR / "curated" / talent_key)
    for d in search_dirs:
        cfg_file = d / "talent_config.json"
        if cfg_file.is_file():
            cfg = json.loads(cfg_file.read_text(encoding="utf-8"))
            cfg.setdefault("non_live_ids", {"original": [], "cover": [], "special": [], "shorts": []})
            cfg.setdefault("hero_slides", [])
            cfg.setdefault("announcements", [])
            cfg.setdefault("voice_packs", [])
            return cfg
    raise KeyError(
        f"Unknown talent {talent_key!r}: not in TALENT_CONFIGS and no talent_config.json found in {search_dirs}"
    )


def build_talent_index(
    talent_key: str,
    sqlite_path: Path,
    staged_subs_dir: Path,
    music_streams_dir: Path,
    output_path: Path,
    curated_dir: Path | None = None,
    only_subtitled_vods: bool = True,
) -> dict[str, Any]:
    cfg = resolve_talent_config(talent_key, curated_dir)
    channel_id = cfg["channel_id"]
    curated_map = load_curated_overrides(curated_dir)
    if curated_map:
        print(f"Loaded {len(curated_map)} curated video classifications from {curated_dir}")

    staged_ids = {
        Path(f).stem for f in glob.glob(str(staged_subs_dir / "*.json"))
    }

    conn = sqlite3.connect(str(sqlite_path))
    conn.row_factory = sqlite3.Row
    rows = conn.execute(
        """
        SELECT video_id, title, description, published_at, duration, actual_start, actual_end, availability, is_live
        FROM videos
        WHERE channel_id = ?
          AND COALESCE(availability, '') != 'unavailable'
        ORDER BY published_at DESC
        """,
        (channel_id,),
    ).fetchall()
    conn.close()

    members_only_re = re.compile(
        r"(メン限|メンバー限定|メンバーシップ限定|メンバーシップ配信|member\s*ship\s*only|members\s*only)",
        re.I,
    )

    non_live_lookup: dict[str, str] = {}
    for kind, ids in cfg["non_live_ids"].items():
        for vid in ids:
            non_live_lookup[vid] = kind

    vods: list[dict[str, Any]] = []
    recent_streams: list[dict[str, Any]] = []
    music_videos: list[dict[str, Any]] = []
    non_live_videos: list[dict[str, Any]] = []

    for r in rows:
        vid = r["video_id"]
        title = (r["title"] or "").strip()
        if members_only_re.search(title):
            continue
        desc = r["description"] or ""
        pub = (r["published_at"] or "")[:10]
        year = pub[:4] if len(pub) >= 4 else "unknown"
        dur_sec = parse_iso_duration(r["duration"])
        has_sub = vid in staged_ids

        curated = curated_map.get(vid)
        if curated and curated.get("category") in ("music_original", "music_cover", "non_live_special", "shorts"):
            ck = curated["category"]
            kind_map = {
                "music_original": "original",
                "music_cover": "cover",
                "non_live_special": "special",
                "shorts": "shorts",
            }
            kind = kind_map[ck]
            item = {
                "id": vid,
                "title": title,
                "date": pub,
                "year": year,
                "duration": dur_sec,
                "kind": kind,
                "has_zh_sub": has_sub,
            }
            if curated.get("summary_zh"):
                item["summary_zh"] = str(curated["summary_zh"]).strip()
            if kind in ("original", "cover"):
                item["collabs"] = curated.get("collabs") or []
                music_videos.append(item)
            else:
                non_live_videos.append(item)
            continue

        if not curated and vid in non_live_lookup:
            kind = non_live_lookup[vid]
            item = {
                "id": vid,
                "title": title,
                "date": pub,
                "year": year,
                "duration": dur_sec,
                "kind": kind,
                "has_zh_sub": has_sub,
            }
            if kind in ("original", "cover"):
                item["collabs"] = detect_collabs(title, desc)
                music_videos.append(item)
            else:
                non_live_videos.append(item)
            continue

        # Route #shorts promos and ultra-short test clips (<= 65s) out of live VODs
        if re.search(r"#shorts?\b", title, re.I) or (0 < dur_sec <= 65):
            non_live_videos.append({
                "id": vid,
                "title": title,
                "date": pub,
                "year": year,
                "duration": dur_sec,
                "kind": "shorts" if re.search(r"#shorts?\b", title, re.I) or (int(r["is_live"] or 0) == 0 and 0 < dur_sec <= 62) else "special",
                "has_zh_sub": has_sub,
            })
            continue

        # Auto-route newly uploaded uncurated non-live videos (MVs, Covers, PVs, Specials)
        if not curated and int(r["is_live"] or 0) == 0 and not r["actual_start"] and dur_sec > 0:
            if dur_sec <= 600 and re.search(r"歌ってみた|\bcover\b|カバー", title, re.I):
                music_videos.append({
                    "id": vid,
                    "title": title,
                    "date": pub,
                    "year": year,
                    "duration": dur_sec,
                    "kind": "cover",
                    "has_zh_sub": has_sub,
                    "collabs": detect_collabs(title, desc),
                })
                continue
            if dur_sec <= 600 and re.search(r"original\s*song|オリジナル曲|official\s*mv|\bmv\b|music\s*video|アニメmv|アニメーションmv", title, re.I):
                music_videos.append({
                    "id": vid,
                    "title": title,
                    "date": pub,
                    "year": year,
                    "duration": dur_sec,
                    "kind": "original",
                    "has_zh_sub": has_sub,
                    "collabs": detect_collabs(title, desc),
                })
                continue
            if dur_sec <= 900:
                non_live_videos.append({
                    "id": vid,
                    "title": title,
                    "date": pub,
                    "year": year,
                    "duration": dur_sec,
                    "kind": "special",
                    "has_zh_sub": has_sub,
                })
                continue

        # Skip unstarted/upcoming placeholder rows (no duration and no actual_start) from archived VODs
        if dur_sec == 0 and not r["actual_start"] and not has_sub:
            continue

        tracks = load_music_tracks(music_streams_dir, vid)
        if curated and curated.get("category") in ("game", "zatsudan", "singing", "event"):
            cat = curated["category"]
            raw_gid = curated.get("game_id") if cat == "game" else None
            norm_gid = CURATED_GAME_ALIASES.get(str(raw_gid).strip(), str(raw_gid).strip()) if raw_gid else None
            if norm_gid and norm_gid in CANONICAL_GAME_DISPLAY:
                norm_gname, norm_ggenre = CANONICAL_GAME_DISPLAY[norm_gid]
            else:
                norm_gname = curated.get("game_name") if cat == "game" else None
                norm_ggenre = (curated.get("game_genre") or "other") if cat == "game" else None
            meta = {
                "category": cat,
                "sub_tags": normalize_sub_tags(cat, list(curated.get("sub_tags") or []), title),
                "game_id": norm_gid,
                "game_name": norm_gname,
                "game_genre": norm_ggenre,
                "is_milestone": bool(curated.get("is_milestone", False)),
                "collabs": [c for c in (curated.get("collabs") or []) if c != talent_key],
            }
        else:
            meta = classify_vod(title, desc, bool(tracks))
            meta["collabs"] = [c for c in meta.get("collabs", []) if c != talent_key]

        # Enforce consistent cross-talent primary category boundaries:
        # 1) Full 3D LIVE concerts -> singing (歌回＆Live)
        # 2) Watchalongs (同時視聴) -> event (紀念＆企劃)
        # 3) Pure New Outfit reveals (non-concert, non-game) -> event (紀念＆企劃)
        t_clean = re.sub(r"ホロライブ|hololive", "", title, flags=re.I)
        is_concert_3d = bool(
            dur_sec >= 1200
            and re.search(r"3d\s*live|3dライブ|生誕ライブ|周年ライブ|anniversary\s*live|birthday.*live", t_clean, re.I)
            and not re.search(r"振り返り|カウントダウン|countdown|凸待ち|同時視聴|同時視聽|感想会|裏トーク", t_clean, re.I)
        )
        is_watchalong_title = bool(re.search(r"同時視聴|同時視聽|watchalong|鑑賞会", t_clean, re.I))
        is_pure_outfit = bool(
            re.search(r"新衣装|新衣裝", t_clean, re.I)
            and not is_concert_3d
            and not re.search(r"歌枠|歌回|カラオケ", t_clean, re.I)
        )
        raw_cur_tags = list(curated.get("sub_tags") or []) if curated else meta["sub_tags"]
        if is_concert_3d and meta["category"] != "singing":
            meta["category"] = "singing"
            meta["game_id"] = meta["game_name"] = meta["game_genre"] = None
            meta["is_milestone"] = True
            meta["sub_tags"] = normalize_sub_tags("singing", raw_cur_tags, title)
        elif is_watchalong_title and meta["category"] not in ("game", "event"):
            meta["category"] = "event"
            meta["game_id"] = meta["game_name"] = meta["game_genre"] = None
            meta["sub_tags"] = normalize_sub_tags("event", raw_cur_tags, title)
        elif is_pure_outfit and meta["category"] not in ("game", "event"):
            meta["category"] = "event"
            meta["game_id"] = meta["game_name"] = meta["game_genre"] = None
            meta["is_milestone"] = True
            meta["sub_tags"] = normalize_sub_tags("event", raw_cur_tags, title)

        vod_entry: dict[str, Any] = {
            "id": vid,
            "title": title,
            "date": pub,
            "year": year,
            "duration": dur_sec,
            "has_zh_sub": has_sub,
            "category": meta["category"],
            "sub_tags": meta["sub_tags"],
            "is_milestone": meta["is_milestone"],
            "collabs": meta["collabs"],
        }
        if curated and curated.get("summary_zh"):
            vod_entry["summary_zh"] = str(curated["summary_zh"]).strip()
        if meta["game_id"]:
            vod_entry["game_id"] = meta["game_id"]
            vod_entry["game_name"] = meta["game_name"]
            vod_entry["game_genre"] = meta["game_genre"]
        if tracks:
            vod_entry["tracks"] = tracks
        compact_w = encode_compact_window(vid, r["actual_start"], r["actual_end"])
        if compact_w:
            vod_entry["w"] = compact_w
        if (r["availability"] or "") == "embed_blocked":
            vod_entry["embed_blocked"] = True

        if len(recent_streams) < 4 and (dur_sec > 0 or r["actual_start"] or has_sub):
            recent_streams.append(vod_entry)

        if only_subtitled_vods and not has_sub:
            continue

        vods.append(vod_entry)

    # Build Game Library (grouped by game_id, episodes ordered oldest -> newest for binge watching)
    games_map: dict[str, list[dict[str, Any]]] = collections.defaultdict(list)
    for v in vods:
        if v.get("game_id"):
            games_map[v["game_id"]].append(v)

    games: list[dict[str, Any]] = []
    for gid, eps in games_map.items():
        eps_asc = sorted(eps, key=lambda x: (x["date"], x["id"]))
        latest = eps_asc[-1]
        earliest = eps_asc[0]
        years = sorted({e["year"] for e in eps_asc if e["year"] != "unknown"})
        count = len(eps_asc)
        series_type = "長篇系列" if count >= 3 else ("短期遊玩" if count == 2 else "單回試玩")
        games.append(
            {
                "id": gid,
                "name": latest["game_name"],
                "genre": latest["game_genre"],
                "count": count,
                "series_type": series_type,
                "earliest_date": earliest["date"],
                "latest_date": latest["date"],
                "years": years,
                "cover_video_id": latest["id"],
                "episode_ids": [e["id"] for e in eps_asc],
                "zh_sub_count": sum(1 for e in eps_asc if e["has_zh_sub"]),
            }
        )
    games.sort(key=lambda g: (-g["count"], g["latest_date"]), reverse=False)
    # Fix secondary sort: latest_date descending when count ties
    games.sort(key=lambda g: (g["count"], g["latest_date"]), reverse=True)

    # Collab roster stats
    member_labels = {mid: label for mid, label, _ in COLLAB_MEMBERS}
    collab_counts = collections.Counter()
    for v in vods:
        for m in v["collabs"]:
            collab_counts[m] += 1
    collab_roster = [
        {"id": mid, "name": member_labels.get(mid, mid), "count": cnt}
        for mid, cnt in collab_counts.most_common()
        if cnt >= 2
    ]

    # Yearly timeline summary
    years_all = sorted({v["year"] for v in vods if v["year"] != "unknown"}, reverse=True)
    timeline: list[dict[str, Any]] = []
    for yr in years_all:
        yr_vods = [v for v in vods if v["year"] == yr]
        yr_milestones = [
            {"id": v["id"], "date": v["date"], "title": v["title"], "kind": "vod"}
            for v in yr_vods
            if v["is_milestone"]
        ]
        yr_songs = [
            {"id": m["id"], "date": m["date"], "title": m["title"], "kind": m["kind"]}
            for m in music_videos
            if m["year"] == yr
        ]
        timeline.append(
            {
                "year": yr,
                "vod_count": len(yr_vods),
                "zh_sub_count": sum(1 for v in yr_vods if v["has_zh_sub"]),
                "milestones": sorted(yr_milestones + yr_songs, key=lambda x: x["date"], reverse=True)[:10],
            }
        )

    total_seconds = sum(v["duration"] for v in vods)
    stats = {
        "total_vods": len(vods),
        "zh_sub_vods": sum(1 for v in vods if v["has_zh_sub"]),
        "total_hours": round(total_seconds / 3600),
        "zatsudan_count": sum(1 for v in vods if v["category"] == "zatsudan"),
        "singing_vod_count": sum(1 for v in vods if v["category"] == "singing"),
        "game_vod_count": sum(1 for v in vods if v["category"] == "game"),
        "event_vod_count": sum(1 for v in vods if v["category"] == "event"),
        "collab_vod_count": sum(1 for v in vods if v["collabs"]),
        "game_titles_count": len(games),
        "original_songs_count": sum(1 for m in music_videos if m["kind"] == "original"),
        "cover_songs_count": sum(1 for m in music_videos if m["kind"] == "cover"),
        "non_live_count": len(non_live_videos),
        "song_tracks_count": sum(len(v.get("tracks", [])) for v in vods),
        "year_span": f"{years_all[-1]}–{years_all[0]}" if years_all else "",
    }

    featured_vod_ids = cfg.get("featured_vod_ids") or auto_pick_featured_lives(vods, limit=6)

    def _vod_blob(v: dict[str, Any]) -> str:
        return f"{v.get('title', '')} {v.get('summary_zh', '')} {' '.join(v.get('sub_tags') or [])}"

    program_tabs: list[dict[str, Any]] = []
    # Pass 1: Evaluate all custom signature tabs first so each VOD belongs cleanly
    # to at most one signature series tab, and record claimed_custom_ids so the
    # catch-all `event` tab never duplicates signature series episodes.
    claimed_custom_ids: set[str] = set()
    custom_results: dict[str, list[str]] = {}
    for rule in cfg.get("program_tab_rules") or []:
        if rule.get("kind", "custom") != "custom":
            continue
        inc_re = re.compile(rule["include_re"], re.I) if rule.get("include_re") else None
        exc_re = re.compile(rule["exclude_re"], re.I) if rule.get("exclude_re") else None
        inc_ids = set(rule.get("include_ids") or [])
        exc_cats = set(rule.get("exclude_categories") or [])
        matched_ids = []
        for v in vods:
            if v["id"] in claimed_custom_ids:
                continue
            if v.get("category") in exc_cats:
                continue
            blob = _vod_blob(v)
            if exc_re and exc_re.search(blob):
                continue
            if v["id"] in inc_ids or (inc_re and inc_re.search(blob)):
                matched_ids.append(v["id"])
                claimed_custom_ids.add(v["id"])
        custom_results[rule["id"]] = matched_ids

    # Pass 2: Emit tabs in configured order; `event` auto-excludes claimed_custom_ids
    # (unless explicitly retained via `keep_re`).
    for rule in cfg.get("program_tab_rules") or []:
        kind = rule.get("kind", "custom")
        if kind == "custom":
            matched_ids = custom_results.get(rule["id"], [])
            if matched_ids:
                program_tabs.append({"id": rule["id"], "kind": "custom", "label": rule["label"], "video_ids": matched_ids})
        elif kind == "event":
            exc_re = re.compile(rule["exclude_re"], re.I) if rule.get("exclude_re") else None
            keep_re = re.compile(rule["keep_re"], re.I) if rule.get("keep_re") else None
            base_vods = []
            for v in vods:
                if not (v.get("category") == "event" or v.get("is_milestone")):
                    continue
                blob = _vod_blob(v)
                if keep_re and keep_re.search(blob):
                    base_vods.append(v)
                    continue
                if v["id"] in claimed_custom_ids:
                    continue
                if exc_re and exc_re.search(blob):
                    continue
                base_vods.append(v)
            sub_filters_out = []
            covered: set[str] = set()
            for sf in rule.get("sub_filters") or []:
                sf_re = re.compile(sf["include_re"], re.I)
                sf_ids = [v["id"] for v in base_vods if sf_re.search(_vod_blob(v))]
                covered.update(sf_ids)
                sub_filters_out.append({"id": sf["id"], "label": sf["label"], "video_ids": sf_ids})
            if sub_filters_out:
                other_ids = [v["id"] for v in base_vods if v["id"] not in covered]
                sub_filters_out.append({"id": "other", "label": "✨ 其他特別企劃", "video_ids": other_ids})
            program_tabs.append({
                "id": rule["id"],
                "kind": "event",
                "label": rule["label"],
                "video_ids": [v["id"] for v in base_vods],
                "sub_filters": sub_filters_out,
            })
        else:
            program_tabs.append({"id": rule["id"], "kind": kind, "label": rule["label"]})

    talent_meta = {
        k: v
        for k, v in cfg.items()
        if k not in ("non_live_ids", "featured_vod_ids", "voice_packs", "voice_packs_credit", "program_tab_rules", "bio_i18n", "tagline_i18n")
    }

    # Apply verbatim official YouTube bio (and optional official X bio) without translation or AI rewrite.
    official_bios_cache_path = Path.home() / ".holoviewer" / "talent-static-publication" / "official_yt_bios.json"
    official_bios: list[dict[str, str]] = []
    if official_bios_cache_path.exists():
        try:
            yt_cache = json.loads(official_bios_cache_path.read_text(encoding="utf-8"))
            yt_entry = yt_cache.get(talent_key) or yt_cache.get(channel_id)
            if isinstance(yt_entry, dict) and str(yt_entry.get("text") or "").strip():
                yt_text = str(yt_entry["text"]).strip()
                talent_meta["bio"] = yt_text
                talent_meta["tagline"] = yt_text
                official_bios.append({"source": "YouTube", "text": yt_text})
        except Exception:
            pass

    x_bio = str(cfg.get("official_x_bio") or "").strip()
    if x_bio and all(b["text"] != x_bio for b in official_bios):
        official_bios.append({"source": "X", "text": x_bio})

    if not official_bios:
        fallback_text = str(talent_meta.get("bio") or talent_meta.get("tagline") or "").strip()
        if fallback_text:
            official_bios.append({"source": "YouTube", "text": fallback_text})

    talent_meta["official_bios"] = official_bios

    payload = {
        "schema_version": 1,
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "talent": talent_meta,
        "stats": stats,
        "featured_vod_ids": featured_vod_ids,
        "program_tabs": program_tabs,
        "announcements": cfg.get("announcements", []),
        "voice_packs_credit": cfg.get("voice_packs_credit"),
        "voice_packs": cfg.get("voice_packs", []),
        "featured_game_ids": [g["id"] for g in games[:8]],
        "recent_streams": recent_streams,
        "collab_roster": collab_roster,
        "timeline": timeline,
        "music_videos": music_videos,
        "non_live_videos": non_live_videos,
        "games": games,
        "vods": vods,
    }

    output_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = output_path.with_name(f".{output_path.name}.tmp")
    tmp_path.write_text(
        json.dumps(payload, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    tmp_path.replace(output_path)
    return payload


def _extract_guard_counts(doc: dict[str, Any]) -> dict[str, int]:
    talent = doc.get("talent") or {}
    return {
        "hero_slides": len(talent.get("hero_slides") or []),
        "links": len(talent.get("links") or []),
        "vods": len(doc.get("vods") or []),
    }


def _fetch_live_talent_json(talent_key: str) -> dict[str, Any] | None:
    import urllib.request

    url = f"https://holoviewer-talent-static-assets.singlebagel.workers.dev/data/talent/{talent_key}.json"
    req = urllib.request.Request(url, headers={"User-Agent": "HoloDocchi-TalentIndexGuard/1.0", "Accept": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            if resp.status == 200:
                return json.loads(resp.read().decode("utf-8"))
    except Exception:
        return None
    return None


def _enforce_no_shrink_guard(
    talent_key: str,
    new_payload: dict[str, Any],
    baseline_docs: list[tuple[str, dict[str, Any]]],
    allow_shrink: bool,
) -> None:
    new_counts = _extract_guard_counts(new_payload)
    regressions: list[str] = []
    for source_label, base_doc in baseline_docs:
        old_counts = _extract_guard_counts(base_doc)
        for field in ("hero_slides", "links", "vods"):
            if new_counts[field] < old_counts[field]:
                regressions.append(f"{source_label} {field}: {old_counts[field]} -> {new_counts[field]}")
    if regressions and not allow_shrink:
        raise RuntimeError(
            f"[ANTI-REGRESSION GATE] Refusing to overwrite/deploy {talent_key}.json due to count shrink "
            f"({'; '.join(regressions)}). Pass --allow-shrink only if intentional."
        )


def main() -> None:
    parser = argparse.ArgumentParser(description="Build Talent Zone static JSON index.")
    parser.add_argument("--talent", default="ayame", help="Talent slug (built-in or curated/<slug>/talent_config.json)")
    parser.add_argument("--sqlite", type=Path, default=DEFAULT_SQLITE)
    parser.add_argument("--staged-subs", type=Path, default=DEFAULT_STAGED_SUBS)
    parser.add_argument("--music-streams", type=Path, default=DEFAULT_MUSIC_STREAMS)
    parser.add_argument("--curated-dir", type=Path, default=None, help="Directory of Gemini-curated batch JSONs")
    parser.add_argument("--include-unsubtitled", action="store_true", help="Include VODs without zh-TW subtitles")
    parser.add_argument("--out", type=Path, default=None)
    parser.add_argument("--deploy", action="store_true", help="Deploy holoviewer-talent-static-assets via wrangler")
    parser.add_argument("--allow-shrink", action="store_true", help="Allow shrinking hero_slides, links, or vods count")
    args = parser.parse_args()

    out = args.out or (DEFAULT_TALENT_STATIC_DIR / "public" / "data" / "talent" / f"{args.talent}.json")
    baselines: list[tuple[str, dict[str, Any]]] = []
    if out.is_file():
        try:
            baselines.append(("local", json.loads(out.read_text(encoding="utf-8"))))
        except Exception:
            pass
    if args.deploy:
        live_doc = _fetch_live_talent_json(args.talent)
        if live_doc:
            baselines.append(("live", live_doc))

    staged_out = out.with_name(f".{out.name}.candidate")
    try:
        payload = build_talent_index(
            talent_key=args.talent,
            sqlite_path=args.sqlite,
            staged_subs_dir=args.staged_subs,
            music_streams_dir=args.music_streams,
            output_path=staged_out,
            curated_dir=args.curated_dir,
            only_subtitled_vods=not args.include_unsubtitled,
        )
        _enforce_no_shrink_guard(args.talent, payload, baselines, args.allow_shrink)
        staged_out.replace(out)
    finally:
        if staged_out.exists():
            staged_out.unlink()

    if args.deploy:
        import subprocess
        import time

        subprocess.run(["npx", "wrangler", "deploy"], cwd=str(DEFAULT_TALENT_STATIC_DIR), check=True)
        expected_counts = _extract_guard_counts(payload)
        verified = False
        for _ in range(4):
            time.sleep(3)
            readback = _fetch_live_talent_json(args.talent)
            if readback and _extract_guard_counts(readback) == expected_counts:
                verified = True
                break
        if not verified:
            raise RuntimeError(f"[READBACK FAILED] Live {args.talent}.json did not match expected counts {expected_counts}")
        print(f"Live HTTPS readback verified for {args.talent}.json: {expected_counts}")
    size_kb = out.stat().st_size / 1024
    print(f"Wrote {out} ({size_kb:.1f} KB)")
    print("Stats:", json.dumps(payload["stats"], ensure_ascii=False, indent=2))
    print("\nTop 20 Games:")
    for g in payload["games"][:20]:
        print(f"  {g['count']:3d} eps | {g['genre']:8s} | {g['name']} ({g['earliest_date'][:4]}–{g['latest_date'][:4]})")
    print("\nTop 15 Collab Members:")
    for m in payload["collab_roster"][:15]:
        print(f"  {m['count']:3d} | {m['name']}")


if __name__ == "__main__":
    main()
