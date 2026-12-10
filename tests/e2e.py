"""画面の全機能テスト（Playwright）：python3 -m http.server 8767 &  python3 tests/e2e.py"""
import asyncio, sys, json
from playwright.async_api import async_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8767/index.html'
results = []
def check(name, cond, detail=''):
    results.append((name, bool(cond)))
    print(('✓ ' if cond else '✗ ') + name + (f'  ({detail})' if detail and not cond else ''))

async def num(pg, sel):
    return int((await pg.inner_text(sel)).replace(',', ''))

async def rig(pg, ranks):
    """次のゲームのカードを指定する（P1, B1, P2, B2, P3, B3 の順）"""
    await pg.evaluate("""(ranks) => { const cards = ranks.concat([10,10,10]).map((r,i)=>({rank:r, suit:i%4}));
      __bac.shoe = { cards, pos: 0, shuffled: false, needsShuffle(){ return false; }, draw(){ return this.cards[this.pos++]; }, get remaining(){ return 300; } }; }""", ranks)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await b.new_page(viewport={'width': 1440, 'height': 950})
        errs = []
        pg.on('console', lambda m: errs.append(f'{m.type}: {m.text}') if m.type in ('error', 'warning') else None)
        pg.on('pageerror', lambda e: errs.append(f'pageerror: {e}'))
        await pg.goto(URL); await pg.wait_for_timeout(400)
        await pg.evaluate("__bac.S.settings.speed='instant'")

        check('初期残高は1,000,000ウォン', await num(pg, '#balance') == 1000000)
        check('シューの最初の20ゲームが進んだ状態から始まる', await pg.evaluate("__bac.S.road.length") == 20)
        check('ビッグロードにTIE以外の結果がすべて丸で並ぶ', await pg.locator('#bigroad .br.P, #bigroad .br.B').count() == await pg.evaluate("__bac.S.road.filter(r=>r.w!=='T').length"))
        check('大眼仔・小路・曱甴路が描かれる', await pg.locator('#bigEye .dr').count() > 0 and await pg.locator('#smallRoad .dr').count() > 0 and await pg.locator('#cockroach .dr').count() > 0)
        check('予測表示（BANKER・PLAYERが来たら）が2行ある', await pg.locator('.ask-row').count() == 2)
        probs = await pg.evaluate("[...document.querySelectorAll('.prob3 .pb b')].map(e=>parseFloat(e.textContent))")
        check('アドバイスにB・P・Tの確率（合計100%）', len(probs) == 3 and abs(sum(probs) - 100) < 0.25, str(probs))
        check('アドバイスに流れの読みと注意書き', '流れ（ビッグロード）の読み' in await pg.inner_text('#advice') and '確率を変えません' in await pg.inner_text('#advice'))
        tbl_txt = await pg.inner_text('.table'); road_txt = await pg.inner_text('.roads-panel')
        check('テーブルに中国語の表記がない', not any(ch in tbl_txt for ch in '庄闲和对超级'))
        check('罫線にも中国語の表記がない', not any(ch in road_txt for ch in '庄闲和对甴'))
        check('ベットエリアが33か所ある', await pg.locator('.spot').count() == 33)
        check('パンフレットと同じ表記（to 1・MAX・丸数字）', '150 to 1' in await pg.inner_text('.spot[data-bet=BN1]') and 'MAX 300,000' in await pg.inner_text('.spot[data-bet=BN1]') and await pg.locator('.mk').count() == 14)
        await pg.click('.spot[data-bet=P]')
        check('クリックで10,000ウォンのチップが置ける（最低ベット）', await num(pg, '#betTotal') == 10000 and await pg.inner_text('.spot[data-bet=P] .stack') == '10K')
        await pg.keyboard.press('4')
        check('数字キー4で500,000のチップを選べる', await pg.get_attribute('.chip[data-v="500000"]', 'aria-checked') == 'true')
        await pg.click('.spot[data-bet=P]')
        check('同じエリアに重ねて置ける（510K）', await pg.inner_text('.spot[data-bet=P] .stack') == '510K')
        await pg.click('#undoBtn')
        check('取り消しで最後のチップが戻る', await num(pg, '#betTotal') == 10000)
        await pg.click('#doubleBtn')
        check('×2 で倍になる', await num(pg, '#betTotal') == 20000)
        await pg.click('.spot[data-bet=T]', button='right')
        await pg.click('.spot[data-bet=T]')
        await pg.click('.spot[data-bet=T]', button='right')
        check('右クリックでそのエリアのチップを戻す', await num(pg, '#betTotal') == 20000 and not await pg.is_visible('.spot[data-bet=T] .stack'))
        await pg.click('#clearBtn')
        check('クリアですべて戻る', await num(pg, '#betTotal') == 0)

        # --- 精算（カードを指定して検算） ---
        await pg.keyboard.press('3')  # 100,000
        await pg.click('.spot[data-bet=P]')
        await pg.keyboard.press('1')  # 10,000
        await pg.click('.spot[data-bet=PN9]')
        await rig(pg, [10, 10, 9, 7])  # P=9, B=7
        await pg.click('#dealBtn'); await pg.wait_for_timeout(200)
        check('PLAYER 9 で勝ち：残高 = 1,000,000 − 110,000 + 200,000 + 60,000', await num(pg, '#balance') == 1150000, await pg.inner_text('#balance'))
        check('勝ったエリアが光る', 'win' in await pg.get_attribute('.spot[data-bet=PN9]', 'class'))
        check('結果の表示', 'PLAYER の勝ち' in await pg.inner_text('#result'))
        check('精算の一覧に配当が出る', '+50,000' in await pg.inner_text('#payout') and '+100,000' in await pg.inner_text('#payout'))
        check('ゲーム後はベットが片付く', await num(pg, '#betTotal') == 0)
        await pg.click('#rebetBtn')
        check('「同じベット」で前回のベットを再現', await num(pg, '#betTotal') == 110000)
        await pg.click('#clearBtn')

        # ドラゴンタイガー6枚（100倍）とビッグ7・P3
        await pg.keyboard.press('1')
        for bet in ['DT', 'P3']:
            await pg.click(f'.spot[data-bet={bet}]')
        before = await num(pg, '#balance')
        await rig(pg, [10, 10, 1, 1, 6, 5])  # P: 0,1 → 6 で 7（3枚）、B: 0,1 → 5 で 6（3枚）
        await pg.click('#dealBtn'); await pg.wait_for_timeout(200)
        check('DRAGON TIGER（6枚）100倍＋PLAYER 3 CARDS 4倍', await num(pg, '#balance') == before + 10000 * 100 + 10000 * 4, f'{before} → {await num(pg, "#balance")}')

        # BANKER の配当ルール
        await pg.click('#settingsBtn')
        await pg.click('input[name=bankerRule][value=half6]')
        await pg.click('#settingsDlg [data-close]')
        check('設定でBANKERの表示が変わる', '1 to 2' in await pg.inner_text('.spot[data-bet=B]'))
        await pg.keyboard.press('3')
        await pg.click('.spot[data-bet=B]')
        before = await num(pg, '#balance')
        await rig(pg, [10, 3, 5, 3, 10])  # B が 6（2枚）で勝ち
        await pg.click('#dealBtn'); await pg.wait_for_timeout(200)
        check('「6で勝つと半額」：100,000 → +50,000', await num(pg, '#balance') == before + 50000, f'{before} → {await num(pg, "#balance")}')
        await pg.click('#settingsBtn'); await pg.click('input[name=bankerRule][value=even]'); await pg.click('#settingsDlg [data-close]')

        # 残高不足
        await pg.evaluate("__bac.S.balance = 30000")
        await pg.keyboard.press('3')
        await pg.click('.spot[data-bet=P]')
        check('残高が足りないとチップを置けない', await num(pg, '#betTotal') == 0 and '残高が足りません' in await pg.inner_text('#toast'))
        await pg.evaluate("__bac.S.balance = 5000000")
        await pg.keyboard.press('5')  # 1,000,000
        await pg.click('.spot[data-bet=DT]')
        check('MAXを超えるベットはできない（DRAGON TIGER 上限300,000）', await num(pg, '#betTotal') == 0 and '上限' in await pg.inner_text('#toast'))
        await pg.keyboard.press('2')  # 50,000
        for i in range(6): await pg.click('.spot[data-bet=DT]')
        check('MAXちょうど（300,000）までは置ける', await pg.inner_text('.spot[data-bet=DT] .stack') == '300K')
        await pg.click('#clearBtn')
        await pg.evaluate("__bac.S.balance = 1150000")

        # 罫線
        await pg.evaluate("__bac.shoe = new (Object.getPrototypeOf(__bac.shoe).constructor === Object ? class{} : Object)") if False else None
        n0 = len(await pg.locator('#bead .bd:not(.empty)').all())
        await pg.evaluate("location.hash=''")
        for i in range(5):
            await rig(pg, [10, 10, 9, 7]); await pg.click('#dealBtn'); await pg.wait_for_timeout(60)
        n1 = len(await pg.locator('#bead .bd:not(.empty)').all())
        check('罫線（ビーズ）に結果が増える', n1 == n0 + 5, f'{n0}→{n1}')
        check('ビッグロードに連続したPLAYERが縦に並ぶ', await pg.locator('#bigroad .br.P').count() >= 5)

        # 保存
        bal = await num(pg, '#balance')
        await pg.reload(); await pg.wait_for_timeout(300)
        check('再読み込みしても残高が残る', await num(pg, '#balance') == bal)
        await pg.evaluate("__bac.S.settings.speed='instant'")
        await pg.keyboard.press('Space'); await pg.wait_for_timeout(100)
        road_n, rem = await pg.evaluate("[__bac.S.road.length, __bac.shoe.remaining]")
        await pg.reload(); await pg.wait_for_timeout(300)
        check('再読み込みしても同じシューの続き（罫線と残りカード）', await pg.evaluate("[__bac.S.road.length, __bac.shoe.remaining]") == [road_n, rem], f'{road_n},{rem}')
        check('設定（BANKERルール）も残る', await pg.evaluate("__bac.S.settings.bankerRule") == 'even')

        # ルール・設定
        await pg.click('#rulesBtn')
        check('ルール画面に配当表（33行）', await pg.locator('table.rules tbody tr').count() == 33)
        check('期待値がプラスのベットに⚠', await pg.locator('table.rules tr.warn').count() >= 1)
        await pg.keyboard.press('Escape')
        await pg.click('#settingsBtn')
        await pg.click('#refillBtn')
        check('残高を戻すときは確認が出る', await pg.is_visible('#refillAsk'))
        await pg.click('input[name=preDeal][value="10"]')
        await pg.click('#refillYes')
        check('残高を1,000,000ウォンに戻せる', await num(pg, '#balance') == 1000000)
        check('設定で最初に進めるゲーム数を変えられる（10ゲーム）', await pg.evaluate("__bac.S.road.length") == 10)
        await pg.click('input[name=preDeal][value="20"]')
        await pg.click('#settingsDlg [data-close]')

        # 通常のシャッフル（本物の山札で200ゲーム）
        await pg.evaluate("__bac.S.settings.speed='instant'")
        for i in range(120):
            await pg.keyboard.press('Space')
        await pg.wait_for_timeout(300)
        check('本物の山札で120ゲーム連続で配れる', await pg.evaluate("__bac.S.stats.rounds") >= 120)
        check('シャッフルされると新しいシューとして罫線が始まり直す（20ゲーム進めた状態から）', 20 <= await pg.evaluate("__bac.S.road.length") < 120)

        # スマホ
        m = await b.new_page(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
        await m.goto(URL); await m.wait_for_timeout(300)
        ov = await m.evaluate('document.documentElement.scrollWidth - window.innerWidth')
        check('スマホで横にはみ出さない', ov <= 0, f'{ov}px')
        await m.evaluate('window.scrollTo(0, 300)')
        box = await m.locator('#dealBtn').bounding_box()
        check('スマホで「配る」が画面下に固定されている', box and box['y'] + box['height'] <= 844 + 1, str(box))
        await m.tap('.spot[data-bet=B]')
        check('スマホでタップしてベットできる', await num(m, '#betTotal') == 10000)
        await m.screenshot(path='/tmp/bac_mobile.png')

        # iPhone の横画面：テーブルが横向き（90度回転）で1画面に収まる
        for (w, h) in [(844, 390), (844, 340), (667, 375), (932, 430)]:
            l = await b.new_page(viewport={'width': w, 'height': h}, is_mobile=True, has_touch=True)
            await l.goto(URL); await l.wait_for_timeout(300)
            g = await l.evaluate('''() => { const r = (s) => document.querySelector(s).getBoundingClientRect();
              const spots = [...document.querySelectorAll('.spot')].map(e => e.getBoundingClientRect());
              return { ovx: document.documentElement.scrollWidth - innerWidth, ovy: document.documentElement.scrollHeight - innerHeight,
                t: r('.table'), P: r('.spot[data-bet=P]'), B: r('.spot[data-bet=B]'), BP: r('.spot[data-bet=BP]'), PN1: r('.spot[data-bet=PN1]'), PN2: r('.spot[data-bet=PN2]'),
                deal: r('#dealBtn'), inside: spots.every(s => s.top >= 0 && s.bottom <= innerHeight && s.left >= 0 && s.right <= innerWidth),
                cards: r('.deal-area') } }''')
            ok = (g['ovx'] <= 0 and g['ovy'] <= 0 and g['t']['width'] > g['t']['height'] and g['P']['right'] <= g['B']['left']
                  and g['B']['top'] > g['BP']['bottom'] and g['PN1']['right'] <= g['PN2']['left'] + 1 and g['inside']
                  and g['deal']['bottom'] <= h and g['cards']['left'] >= g['t']['right'])
            check(f'横画面 {w}×{h}：テーブルが横向きで全エリアと「配る」が1画面に収まる', ok, json.dumps({k: g[k] for k in ('ovx', 'ovy', 'inside')}))
            if (w, h) == (844, 390):
                await l.evaluate("__bac.S.settings.speed='instant'")
                await l.tap('.spot[data-bet=P]'); await l.tap('#dealBtn'); await l.wait_for_timeout(200)
                check('横画面でタップしてベット・配る', await l.locator('#cardsP .card').count() >= 2 and await l.evaluate("__bac.S.road.length") == 21)
                check('横画面で右側のパネルがスクロールできる', await l.evaluate("(e => e.scrollHeight > e.clientHeight && getComputedStyle(e).overflowY === 'auto')(document.querySelector('.side-panel'))"))
                await l.screenshot(path='/tmp/bac_landscape.png')
            await l.close()

        check('コンソールエラーがない', not errs, '; '.join(errs[:3]))
        await b.close()
    ok = sum(1 for r in results if r[1])
    print(f'\n{ok} / {len(results)} 項目に合格')
    sys.exit(0 if ok == len(results) else 1)
asyncio.run(main())
