import type { EngineInterface, Register, ThemeSetArgs } from 'claude-code'

import { makeColors } from './make-colors.js'
import { SCENES } from './scenes.js'

// 台灣藍鵲 / Taiwan Blue Magpie: a night plate in white engraved lines. When a
// session opens, the lines draw the magpie stroke by stroke and the title is
// written in gold, a sparkler at the pen tip. The "重播開場" button above the
// prompt turns the plate into fine dots that drift away, then draws it again.
// "鳥鳴聲" plays a real Taiwan blue magpie call (Sunny Tseng, XC631375,
// xeno-canto, CC BY-NC-SA 4.0), cut to 0:05-1:00; press it again to stop.
const { theme, problems } = makeColors({
  label: '台灣藍鵲',
  id: 'taiwan-magpie',
  only: 'dark',
  // magpie blue for accents, its red bill for danger
  roles: { accent: '#7f9be6', danger: '#e2585d', success: '#6fae86', warning: '#d9a650', pro: '#a993e6' },
  dark: {
    gray: {
      anchors: {
        'surface-0': '#10131d',
        'surface-1': '#151927',
        'surface-2': '#1a1f30',
        'surface-3': '#1d2335',
        'text-primary': '#e9ecf7',
        'text-secondary': '#c4c9dc',
        'text-muted': '#9ca3bb',
      },
    },
  },
})

const SCENE = 'taiwan-magpie'
// The opening runs about 22 seconds; leave it a little more before the still plate.
const OPENING_MS = 28_000
// The dissolve: lines turn to dots (1.2 s), then drift up and fade (to 2.5 s).
const DISSOLVE_MS = 2_700
const CALL = 'sounds/magpie-call.mp3'
const ALT = '夜色裡，白色線條畫成的台灣藍鵲背對著停在枯枝上，長尾垂下，紅嘴；左下用亮金色寫著台灣藍鵲 Taiwan Blue Magpie'

const look: ThemeSetArgs = {
  colors: theme,
  backdrop: { scene: SCENE, glass: { blur: 14, opacity: 0.6 } },
  overrideColorScheme: 'dark',
}

type Phase = 'opening' | 'still' | 'dissolve'
// play counts each drawing, so every replay is a new picture (see tag below);
// active: whether the session's one theme is this one (another theme mod may
// set its own later), so the replay button shows only with the magpie
// calling: the bird call now playing, to stop it
type Show = { phase: Phase; play: number; active: boolean; timer?: { cancel: () => void }; calling?: AbortController }

// Whether a theme.set names this plate's scene
const isMine = (args: ThemeSetArgs) => {
  const b = args.backdrop

  return typeof b === 'object' && b !== null && 'scene' in b && b.scene === SCENE
}

// The app keeps a picture it has seen before, finished animation and all, so a
// replay of the same markup could show nothing new. Each play gets its own id
// on the root element, which makes it a new picture that starts from the top.
const tag = (svg: string, play: number) => svg.replace('<svg ', `<svg id="play${play}" `)

// Draws the plate from the start; after the opening, the finished plate stays.
function openPlate($: EngineInterface, st: Show) {
  st.timer?.cancel()
  st.play += 1
  st.phase = 'opening'
  $.ui.invalidate('ui.render')
  st.timer = $.clock.after(OPENING_MS, () => {
    st.phase = 'still'
    $.ui.invalidate('ui.render')
  })
}

// Notes whether the magpie is the theme now; the buttons follow on the next
// draw, and a call still playing stops when another theme takes over.
function follow($: EngineInterface, st: Show, active: boolean) {
  if (st.active !== active) {
    st.active = active
    if (!active) {
      st.calling?.abort()
    }
    $.ui.invalidate('ui.render')
  }
}

// Windows: the engine has no player there, so Windows' own media player plays
// the call, in a PowerShell that writes a dot a quarter second while it plays.
const winPlayer = (file: string) => [
  'powershell.exe', '-NoProfile', '-NonInteractive', '-Command',
  [
    'Add-Type -AssemblyName PresentationCore',
    '$p = New-Object System.Windows.Media.MediaPlayer',
    `$p.Open([uri]'${file.replace(/'/g, "''")}')`,
    '$p.Volume = 0.8',
    '$p.Play()',
    'for ($i = 0; $i -lt 400; $i++) { Start-Sleep -Milliseconds 250; if ($p.NaturalDuration.HasTimeSpan -and $p.Position -ge $p.NaturalDuration.TimeSpan) { break }; [Console]::Out.Write("."); [Console]::Out.Flush() }',
    '$p.Close()',
  ].join('; '),
]

// Plays the call to its end, or until the signal stops it.
async function playCall($: EngineInterface, signal: AbortSignal) {
  // a drive letter (C:\...) says the host is Windows
  if (!/^[A-Za-z]:[\\/]/.test($.plugin.root)) {
    await $.audio.play({ asset: CALL }, { signal })

    return
  }

  const child = $.process.spawn({ argv: winPlayer(`${$.plugin.root}/${CALL}`.replace(/\//g, '\\')) })

  for await (const piece of child) {
    if (signal.aborted) {
      break
    }
    if ('stream' in piece && piece.stream === 'stderr') {
      throw new Error(piece.text.trim().split('\n')[0] ?? 'PowerShell')
    }
  }
}

// The bird call: plays once; pressed while playing, it stops.
async function birdsong($: EngineInterface, st: Show) {
  if (st.calling !== undefined) {
    st.calling.abort()

    return
  }

  const calling = new AbortController()

  st.calling = calling
  $.ui.invalidate('ui.render')
  try {
    await playCall($, calling.signal)
  } catch (error) {
    $.ui.toast(`鳥鳴聲放不出來：${error instanceof Error ? error.message : String(error)}`)
  } finally {
    if (st.calling === calling) {
      st.calling = undefined
      $.ui.invalidate('ui.render')
    }
  }
}

// Replay: the plate breaks into fine dots that drift away, then draws again.
function replay($: EngineInterface, st: Show) {
  if (st.phase === 'dissolve') {
    return
  }
  st.timer?.cancel()
  st.play += 1
  st.phase = 'dissolve'
  $.ui.invalidate('ui.render')
  st.timer = $.clock.after(DISSOLVE_MS, () => openPlate($, st))
}

export const register: Register = (on) => {
  const st: Show = { phase: 'opening', play: 0, active: false }

  // Every theme set, heard or made, takes the next number, and only the newest one
  // that was not refused decides whether this theme stands: when two mods start at
  // once, the answer to an older set can come back after a newer one was heard.
  let sets = 0
  let decided = 0

  // One theme stands at a time, the latest set, whichever mod set it: follow
  // every set and clear, so the button leaves when another theme takes over.
  on('theme.set', async ($, e, next) => {
    const turn = ++sets
    const result = await next(e)

    if (!('deny' in result) && turn > decided) {
      decided = turn
      follow($, st, isMine(e))
    }

    return result
  })

  on('theme.clear', async ($, e, next) => {
    const turn = ++sets
    const result = await next(e)

    if (!('deny' in result) && turn > decided) {
      decided = turn
      follow($, st, false)
    }

    return result
  })

  on('session.start', async ($, e, next) => {
    const unpainted = problems.find(line => line.startsWith("Desktop won't paint"))

    if (unpainted !== undefined) {
      $.ui.toast(unpainted)
    }
    await $.command.register({ name: 'magpie-replay', description: '重播台灣藍鵲的開場（線條化成小點散去，再重新畫一次）' })
    const turn = ++sets
    const set = await $.theme.set(look)

    if (!set.isDrawn) {
      $.ui.status(set.reason)
    }
    // The mod's own set may not pass through its own theme.set hook; if it did, or a newer set
    // was heard meanwhile, that one has decided already.
    if (turn > decided) {
      decided = turn
      follow($, st, set.isDrawn || set.requestId !== undefined)
    }
    openPlate($, st)

    return next(e)
  })

  on('command.run', { command: 'magpie-replay' }, async $ => {
    if (!st.active) {
      return { text: '現在用的不是台灣藍鵲外觀，沒有開場可以重播。' }
    }
    replay($, st)

    return { text: '台灣藍鵲重新畫一次。' }
  })

  // 輸入框上方兩顆小按鈕：重播開場、鳥鳴聲
  on('ui.render', { component: 'AbovePrompt' }, ($, e, next) => {
    if (!st.active || e.surface !== 'desktop' || e.props.hasSurvey) {
      return next(e)
    }

    const { Box, Button } = $.ui.resolve(e)

    return (
      <Box flexDirection="row" gap="md">
        <Button key="magpie-replay" label="重播開場" onPress={() => replay($, st)} />
        <Button key="magpie-call" label={st.calling === undefined ? '鳥鳴聲' : '停止鳥鳴'} onPress={() => void birdsong($, st)} />
      </Box>
    )
  })

  on('ui.render', { component: 'Backdrop' }, ($, e, next) => {
    if ((e.surface !== 'desktop' && e.surface !== 'mobile') || e.props.scene !== SCENE) {
      return next(e)
    }

    const { Svg } = $.ui.resolve(e)
    const source = st.phase === 'opening' ? SCENES.opening : st.phase === 'dissolve' ? SCENES.dissolve : SCENES.still

    return <Svg source={tag(source, st.play)} alt={ALT} />
  })
}
