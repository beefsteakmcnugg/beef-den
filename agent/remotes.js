import {codes} from './codes.js'

const xfinity = 'https://www.xfinity.com/support/articles/programming-your-xfinity-remote'
const directv = 'https://www.directv.com/support/article/000092856'
const tds = 'https://tdstelecom.com/support/tds-tv-plus/show-me-the-basics/tds-tv-plus-remote-control-overview.html'
const atlas = 'https://urcsupport.com/urc_product/atlas-urc1056a03/'
const steps = {
  'Spectrum URC1160': [
    'Hold MENU + OK until INPUT flashes twice. Enter the five-digit code. Test Power and Volume.',
    'For popular TVs, hold MENU + OK until INPUT flashes twice, then tap TV POWER. Hold the brand digit until the TV shuts off.',
    '1 Insignia or Dynex · 2 LG or Zenith · 3 Panasonic · 4 Philips or Magnavox · 5 RCA or TCL · 6 Samsung · 7 Sharp · 8 Sony · 9 Toshiba · 0 Vizio'
  ],
  'Charter C4000': [
    'Press TV, AUX or DVD for the device. Hold SETUP until that key flashes twice. Enter the five-digit code and test Power.',
    'Check the model before programming. The C4000 uses a five-digit code. If the mode key gives one long flash, recheck the code and try again.'
  ],
  'Xfinity XR5': [
    'Hold SETUP until red changes to green. Enter the five-digit TV code. Two green flashes confirm entry.',
    'Check Power, Volume and Mute. If any fail, try the next code.'
  ],
  'Verizon Fios P265 / P283': [
    'For P265, hold OK + 0 until the red light flashes twice and stays on. Enter the three-digit brand code.',
    'Tap CH+ once per second until the TV shuts off. Turn it back on. Check Volume, Mute and A/V, then press OK to save.',
    'For P283, hold OK alone until the light flashes twice and stays on. Enter the three-digit code, then follow the same CH+ and OK steps.'
  ],
  'Verizon Fios 4-button': ['Use the four-digit list with the instructions for your exact model. Check the model inside the battery cover.'],
  'Insignia NS-RMT5D21 / NS-RMT8D21': [
    'Choose the device button. Hold SETUP until the light flashes twice. Enter the four-digit code. Two flashes confirm entry.',
    'Aim at the device and test Power. Try the next code if it fails. For TVs, also check Volume and Input.'
  ],
  'TiVo 7020': [
    'Hold TiVo + TV PWR for three seconds until the light stays on. Enter the four-digit code and check Power, Volume and Mute.',
    'For Input, repeat using TiVo + INPUT. Check that the TV shows the source menu.'
  ],
  'Titan 5-device': ['Check the device mode and use the five-digit code with the setup sequence in the linked manual.'],
  'Slate URC8200BB': ['For the cable box, hold SETUP for two flashes, press STB POWER and enter the five-digit code. Test Power and channel changes.'],
  'Cox Contour XR11': [
    'For the TV, hold SETUP until the light turns green. Enter the five-digit TV code. Test Power and Volume.',
    'For the box, hold SETUP until green, tap CONTOUR and enter the three digits shown on the TV.'
  ],
  'Roku TV by provider': [
    'Choose the remote provider and follow its TV programming sequence. Try the codes in order. Test Power and Volume.',
    'These codes are for TVs with Roku built in. For a streaming stick, program the remote for the TV brand.'
  ],
  'RCA RCR504BE / CRCR504BE': [
    'Hold CODE SEARCH until the light stays on. Release, press TV and enter the four-digit code.',
    'For a search, repeat through TV, then tap ON/OFF until the TV shuts off. Press ENTER within four seconds to save.'
  ],
  'Optimum URC2464': [
    'Press TV POWER. Hold TV + SEL for two flashes, enter the four-digit code and test TV POWER.',
    'To search, hold TV + SEL for two flashes. Hold SEL until the TV shuts off, then release.'
  ]
}
const guides = [
  ['Mediacom Champion URC2025B1', 'https://urcsupport.com/urc_product/champion-urc2025b1/', 'Turn on the TV. Press TV and hold SETUP until the TV key flashes twice. Enter the code from CodeFinder, then test Power and Volume.'],
  ['Mediacom Champion URC2025B2', 'https://urcsupport.com/urc_product/champion-urc2025b2/', 'Press TV, hold SETUP for two flashes and type the CodeFinder code. Test the TV. For popular brands, hold SETUP for two flashes, press TV and hold the brand digit from the chart until the TV shuts off.'],
  ['Mediacom Delta URC3068', 'https://urcsupport.com/urc_product/delta-urc3068/', 'Hold SET until the light flashes twice. Enter the TV code from CodeFinder and test Power.', 'To search, hold SET for two flashes and enter 991. Tap CH+ until the TV shuts off, then hold SET until the light flashes twice to save.'],
  ['Sparklight / Cable One Motorola', 'https://support.sparklight.com/hc/en-us/articles/115009379088-Universal-Remote-Codes', 'For the TV, press TV and hold SETUP until two flashes. Enter 991 and tap CH+ until the TV turns off. Press SETUP to save.', 'For the Motorola receiver, press CBL, hold SETUP for two flashes and enter 0476. Check channel changes.'],
  ['Xfinity X1 voice pairing', xfinity, 'Point the remote at the box and say “Program remote” while holding the microphone button. Wait for the pairing notice.', 'Choose Yes to control power and volume. Enter the TV brand, select OK and test volume. Follow the prompts for an audio device.'],
  ['Xfinity XR2', xfinity, 'Choose XR2 in the Xfinity code finder. Find the TV brand, hold SETUP until the light turns green and enter the TV code. Test Power and Volume.'],
  ['Xfinity XR15', xfinity, 'Hold Xfinity + Mute for five seconds until the light turns green. Enter the five-digit TV code from the lookup tool. Two green flashes confirm entry. Test Power, Volume and Mute.', 'For box pairing, hold Xfinity + Info for five seconds and enter the three digits on the screen.'],
  ['Xfinity XR11', xfinity, 'Hold SETUP until the light turns green. Enter 991 and wait for two flashes. Tap CH+ until the TV shuts off, then press SETUP to save.', 'Test Power and Volume. For box setup, hold the microphone and say “Program remote.”'],
  ['Xfinity XR16', xfinity, 'Point at the box and hold the microphone. Say “Program remote” and follow the prompts for TV and audio.'],
  ['Cox Contour XR15', 'https://urcsupport.com/urc_product/cox-xr15/', 'Hold CONTOUR + Mute for five seconds until green. Enter the TV code from CodeFinder. Check Power and Volume.', 'For the box, hold CONTOUR + Info until green. Enter the three digits shown on screen.'],
  ['DIRECTV Genie RC71 / RC72 / RC73', directv, 'Aim at the Genie receiver. Hold Mute + Enter until the green light flashes twice. Wait for the RF confirmation on screen.', 'Press MENU → Settings → Remote Control → Program Remote. Select the TV or audio device and follow the prompts.'],
  ['DIRECTV Universal RC series', directv, 'On an HD receiver, press MENU → Settings & Help → Settings → Remote Control → Program Remote. Choose the device and follow the prompts.', 'For TV input control, slide the switch to TV. Hold Mute + Select for two green flashes, enter 960 and slide back to DIRECTV.'],
  ['DISH 54.0 voice remote', 'https://support.dish.com/content/dam/mydish/support/guides/remotes/54.0%20Quick%20Start%20Guide%20-%20English.pdf', 'On the receiver, press SYS INFO or the remote icon. Press SAT on the remote to pair.', 'Open Home → Settings → Remote Control → TV → TV Pairing Wizard. Follow the prompts and check Volume.'],
  ['DISH 21.0 / 21.1', 'https://support.dish.com/content/dam/mydish/support/guides/remotes/quick-start-21.pdf', 'Hold TV until all four mode keys light up. Enter the three-digit TV code from the manual, then press #. Test TV Power.', 'To pair the receiver, press SYSTEM INFO on the receiver, then SAT and RECORD on the remote.'],
  ['Verizon Fios TV One voice remote', 'https://www.verizon.com/support/residential/tv/equipment/remote-control/voice-remote', 'Aim at the box. Hold Play/Pause + 0 until the blue light flashes. Release and wait until it stops.', 'Select Menu → Settings → Voice Control → Fios TV Voice Remote → Program Voice Remote. Try Automatic Setup first, then Manual Setup.'],
  ['AT&T U-verse S10 / S20 / S30', 'https://www.att.com/support/article/u-verse-tv/KM1009898/', 'Press Menu → Help → Information → Remote Control Setup. Choose the exact remote pictured on the screen. Select your TV or audio device and test the controls.'],
  ['Frontier TV', 'https://frontier.com/helpcenter/tv/how-to-use-frontier-tv-remote-control', 'With both devices on, hold OK + Live TV and release both together. Enter 922, then hold Play. Release as soon as the TV turns off. Press Enter to save.', 'For direct setup, hold OK + TV, release both and type the four-digit TV code from the manual.'],
  ['TDS TV+ Evo', tds, 'Press TiVo → Menu → Settings → Remote Settings. Select remote pairing for the box or Remote Control Programming for the TV or receiver. Follow the on-screen steps.'],
  ['TDS TV+ Arris', tds, 'Press the Bluetooth button on the side of the box. Hold TiVo + Back until the light changes, then release. Five quick flashes confirm pairing.'],
  ['Breezeline Stream TV', 'https://help.breezeline.com/article/how-do-i-program-my-new-or-replacement-1146', 'For first setup, press TiVo. For a replacement remote, hold TiVo + Back until red. Wait for five quick amber flashes. If a list appears, select the remote and press OK.'],
  ['altafiber Fioptics+ S6A', 'https://www.altafiber.com/getmedia/372d143d-97e5-4f09-bcb0-d0bb288b9284/Fioptics-Set-Top-Box-S6A-Remote-Guide.pdf', 'Hold TiVo + Back for about three seconds until solid red. Release and watch for five flashes. Check the TiVo home screen.'],
  ['WOW! Experience', 'https://urcsupport.com/urc_product/wow-remote/', 'Hold OK + Mute until Power flashes twice. Press A for TV or B for audio. Hold the brand digit from the linked chart while aiming at the device. Release when it shuts off.'],
  ['Mediacom / Buckeye Atlas URC1056A03', atlas, 'Press TV and hold SETUP for two flashes. Enter a code from CodeFinder. Test the TV.', 'For a search, press TV, hold SETUP for two flashes and enter 991. Aim at the TV and tap CH+ until it turns off. Hold SETUP until the mode key flashes twice to save.'],
  ['Mediacom Xtream TiVo S5', 'https://urcsupport.com/mediacom/', 'Check for URC7020 on the remote. Use the TiVo 7020 codes and press TiVo + TV PWR for three seconds. Enter the four-digit code. For input, use TiVo + INPUT instead.'],
  ['GE / Jasco CL3, CL4, CL5, CL6', 'https://byjasco.com/pages/universal-remote-codes', 'Find the CL version inside the battery compartment. Choose that version and the device type in the code finder. Follow the instructions for the exact remote.']
]
export const remotes = [
  ...Object.entries(codes).map(([name, data]) => ({name, ...data, steps: steps[name]})),
  ...guides.map(([name, source, ...steps]) => ({name, source, steps}))
].sort((a,b) => a.name.localeCompare(b.name))
