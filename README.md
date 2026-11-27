# Claude Desktop 台灣藍鵲外觀 · Taiwan Blue Magpie Theme

<img src="docs/opening.gif" alt="開場動畫：夜色裡，白色線條畫成的台灣藍鵲背對著停在枯枝上，長尾垂下，紅嘴；左下用亮金色寫著台灣藍鵲 Taiwan Blue Magpie" width="800">

替 Claude Desktop 的 Code 分頁鋪上一張夜色裡的銅版畫。每次開啟對話，白色的線條會像好幾支筆同時下筆，從頭的輪廓開始，一道道畫出停在枯枝上的台灣藍鵲：背上的羽毛、順著羽軸往後下斜收攏的翅膀、黑白相間的長尾，最後點上紅嘴。鳥畫好之後，左下角用亮金色一筆一筆寫出「台灣藍鵲」與 *Taiwan Blue Magpie*，筆尖帶著仙女棒的星火。整張圖沒有一張照片或點陣圖，全部是數學算出來的線條：疏密就是明暗。

A night plate in engraved white lines for the Claude Desktop Code tab. Each time a session opens, the lines draw a Taiwan blue magpie perched on a dead branch, as if many pens were at work: the head first, then the back, the folded wings, the long black-and-white tail, and last the red bill. Then the title is written stroke by stroke in bright gold, a sparkler at the pen tip. There is no photo or bitmap anywhere: every mark is a computed line, and how close the lines sit is how dark the plate is.

這是社群作品，與 Anthropic 無關。This is a community project, not affiliated with Anthropic.

| 題字 Title | 藍鵲 The magpie | 尾端 The tail |
| --- | --- | --- |
| <img src="docs/title.png" width="260" alt="亮金色的題字"> | <img src="docs/magpie.png" width="260" alt="藍鵲的頭與背"> | <img src="docs/tail.png" width="260" alt="尾羽的人字紋與白端"> |

## 安裝 Install

在終端機的 Claude Code 提示列輸入 (at the prompt of a Claude Code terminal session):

```
/plugin install taiwan-magpie-theme --marketplace guinea19820623-star/taiwan-magpie-theme
```

出現 `Add marketplace?` 時按 `y`，再選安裝範圍（user scope 會套用到之後的每個對話）。Answer `y` to add the marketplace, then pick a scope (user scope applies to every session after).

從一般的命令列 (from a shell):

```
claude plugin install taiwan-magpie-theme --marketplace guinea19820623-star/taiwan-magpie-theme
```

在 Claude Desktop 裡 (in the desktop app, where `/plugin` does not run): 點提示框旁的 **+** → **Plugins** → **Add marketplace**，輸入 `guinea19820623-star/taiwan-magpie-theme`，再按 **Add plugin**。

這個外觀只有深色版，裝好之後介面會切成深色。The theme is dark only, so the app switches to dark mode while it is on.

同一個對話一次只會有一個主題，最後套用的那個為準。要換成別的主題，請到 **+ → Plugins** 把不用的主題外掛關掉，再開新對話。別的主題接手時，「重播開場」按鈕會自己收起來。Only one theme stands per session, the last one set. To switch, turn the other theme plugin off under **+ → Plugins** and open a new session; when another theme takes over, the replay button goes away.

## 重播開場 Replay

輸入框上方有一顆「重播開場」的按鈕；按下去，整張圖會先化成細小的光點往上飄散，再從頭畫一次。也可以輸入 `/magpie-replay`。

Press **重播開場** above the prompt, or type `/magpie-replay`: the plate breaks into fine dots that drift away, then draws itself again.

如果系統設定了「減少動態效果」，背景會直接顯示畫好的樣子。

## 鳥鳴聲 Bird call

按輸入框上方的「鳥鳴聲」，會播放一段真實的台灣藍鵲叫聲（約 55 秒），播放中再按一次「停止鳥鳴」就會停下。錄音來自 xeno-canto，攝於嘉義梅山。

Press **鳥鳴聲** above the prompt to hear a real Taiwan blue magpie call (about 55 seconds), recorded at Meishan, Taiwan; press **停止鳥鳴** to stop it.

在 Windows 上由系統內建的媒體播放器（透過 PowerShell）播放，macOS 用系統的 afplay；沒有播放器的系統不會出聲。On Windows the call plays through Windows' own media player (via PowerShell), on macOS through afplay; a system with no player stays silent.With reduced motion on, the finished plate shows without the animation.

## 怎麼畫的 How it is drawn

- 輪廓是照一張參考照片（關渡自然公園，攝影：曾雲龍）量出比例後重新構成的；排線全部由程式算出來：沿輪廓往內一圈圈的等距線、繞著身體的 ∪ 形緯線、順著羽軸往後下斜的翅膀排線、羽軸兩側斜出的羽枝（人字紋）。The outlines were measured from a reference photograph (taken at Guandu Nature Park by 曾雲龍) and redrawn; every hatch line is computed: contour lines, curved latitude lines around the body, wing lines that follow the feather shafts back and down, and barbs leaning off each feather shaft.
- 夜版是「刮畫」：線代表光，所以黑頭罩只留月光照到的邊，白色的尾端反而最亮。The night plate works like scratchboard: lines are light, so the black hood keeps only a moonlit rim, and the white tail tips are the brightest part.
- 題字用全字庫正楷體與 IM FELL English Italic 的字形轉成向量路徑（沒有內嵌字型檔），再用照筆順排好的筆畫當毛筆，在遮罩裡一筆一筆刷出來。The lettering uses glyph outlines of TW-Kai and IM FELL English Italic, turned into vector paths (no font file is embedded), revealed through a mask by strokes laid out in stroke order.
- 產生圖的程式在 `tools/`：`node tools/mkline.js` 畫出 SVG，`node tools/mkscenes.js` 打包成 `hooks/scenes.js`。The generator is in `tools/`: `node tools/mkline.js` draws the SVG and `node tools/mkscenes.js` bundles it into `hooks/scenes.js`.

## 致謝 Thanks

參考照片拍攝於關渡自然公園，攝影：曾雲龍。The reference photograph was taken at Guandu Nature Park by 曾雲龍.

鳥鳴聲：Sunny Tseng, XC631375. Accessible at [www.xeno-canto.org/631375](https://xeno-canto.org/631375). 授權 [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/)；剪取原錄音 0:05–1:00（去掉開頭的腳步聲與結尾的金屬敲擊聲），頭尾加短淡入淡出。The bird call is cut to 0:05–1:00 of the original, with short fades, under the same license.

## 授權 License

程式碼採 MIT 授權。題字的字形來自兩套 SIL Open Font License 1.1 的字型；鳥鳴聲的錄音採 CC BY-NC-SA 4.0（非商業、相同方式分享），不屬於 MIT。出處與授權都寫在 [LICENSE](LICENSE)。Code under MIT; the title glyphs come from two OFL 1.1 typefaces, and the bird call recording is CC BY-NC-SA 4.0, not MIT; all are credited in [LICENSE](LICENSE).
