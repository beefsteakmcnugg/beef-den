import {icon} from './app.js'

export const guides = [
  {
    id:'backhaul', name:'Ethernet backhaul', group:'Networking', icon:'network',
    source:'https://www.tp-link.com/us/support/faq/1794/',
    diagrams:[
      ['Router mode', ['Modem or ONT','WAN · Main mesh · LAN','Switch','Satellite nodes']],
      ['Access point mode', ['Existing router · LAN','Switch','Main mesh + satellites']]
    ],
    steps:[
      'Identify which box routes traffic. In router mode, the main mesh unit must sit between the modem and the satellite nodes.',
      'For Deco, add all units in the app over Wi-Fi first. Run Ethernet from the main unit’s LAN port to the switch, then from the switch to each satellite.',
      'If the existing router handles routing, use access point mode. On Deco, all units can then connect to the same downstream switch.',
      'Check each node’s connection in the app. If it stays wireless, try a known-good cable directly between the nodes before testing the switch.',
      'Run a speed test near the gateway and again in the problem room. Add both readings to the visit.'
    ],
    link:['wifi','Test both rooms']
  },
  {
    id:'nest',name:'Wiring Google Nest Wifi',group:'Networking',icon:'cable',
    source:'https://support.google.com/googlehome/answer/7215624',
    diagrams:[['Wired mesh',['Modem','Nest router · WAN → LAN','Switch','Wired Wifi point']]],
    steps:[
      'Check the model. Nest Wifi points with built-in speakers lack Ethernet ports. Nest Wifi Pro forms its own mesh with other Pro units.',
      'Set up the primary router and points in Google Home. Connect the primary router’s LAN port to the downstream switch.',
      'Connect the switch to each compatible point. Keep the modem upstream of the primary router.',
      'Run a mesh test and check the connection in the room where the customer uses Wi-Fi.'
    ]
  },
  {
    id:'arc',name:'TV and soundbar audio',group:'Home theater',icon:'tv',
    source:'https://support.sonos.com/en/article/set-up-your-sonos-arc',
    diagrams:[['HDMI audio return',['Cable box · HDMI OUT','TV · HDMI IN','TV · HDMI ARC / eARC','Soundbar · TV port']]],
    steps:[
      'Find the TV port labeled ARC or eARC. Connect it to the soundbar’s TV port. Leave the cable box on a separate HDMI input.',
      'Select the external audio system in TV settings. Enable HDMI-CEC for volume and power control. The setting name varies by brand.',
      'Play a built-in streaming app and then the cable box. Check volume, mute and lip sync on both sources.',
      'For Sonos Arc, confirm the audio format in the Sonos app. Optical adapters limit some features, including TV power control through voice commands.'
    ]
  },
  {
    id:'input',name:'No signal on the TV',group:'Home theater',icon:'tv',
    source:'https://support.roku.com/en-us/article/set-up-your-streaming-stickplus',
    diagrams:[['Signal path',['Source · HDMI OUT','HDMI cable','TV · HDMI 2','Remote · Input → HDMI 2']]],
    steps:[
      'Check that the source is powered on. Follow the cable to the numbered HDMI port on the TV.',
      'Use Input or Source to select that port. If the TV menu works but the source is missing, reseat the cable at both ends.',
      'If there is a receiver or switch, test the source directly on the TV using a known-good cable. Try a second input.',
      'Restore the intended wiring and label the input. Show the customer how to return to it after using a streaming app.'
    ]
  },
  {
    id:'windows',name:'Windows Update',group:'Updates',icon:'monitor',
    source:'https://support.microsoft.com/en-us/windows/deployment/updates-lifecycle/install-windows-updates',
    diagrams:[['Windows 11',['Settings','Windows Update','Check for updates','Restart and check again']]],
    steps:[
      'Plug in the PC and save open files. Ask before restarting.',
      'Open Settings → Windows Update. Check for updates and install the available updates.',
      'Restart when prompted. Check again and review Update history for failed installations.',
      'Run winver to confirm the version and build. Test Wi-Fi, audio and any connected peripherals.'
    ],
    link:['pc','PC setup commands']
  },
  {
    id:'airpods',name:'AirPods firmware',group:'Updates',icon:'radio',
    source:'https://support.apple.com/en-us/106340',
    diagrams:[['AirPods and AirPods Pro',['Phone · Wi-Fi + Bluetooth','Charging case · Power','Lid closed · 30 minutes','Reconnect and verify']]],
    steps:[
      'Connect AirPods to an updated iPhone, iPad or Mac. Turn on Bluetooth and connect the device to Wi-Fi.',
      'Plug the charging case into power. Put the earbuds inside, close the lid and keep the case near the paired device.',
      'Wait at least 30 minutes. Reopen the lid and reconnect.',
      'On iPhone, open Settings → Bluetooth → the info button next to the AirPods. Compare the firmware version with Apple’s current list.'
    ]
  },
  {
    id:'streamer',name:'Google TV Streamer (4K)',group:'Product notes',icon:'tv',
    source:'https://support.google.com/googletv/answer/15273676?hl=en',
    diagrams:[['Connections',['Router · LAN','Streamer · Ethernet','Streamer · HDMI OUT','TV · HDMI IN']]],
    steps:[
      'The Google TV Streamer (4K) has a built-in Ethernet port. Check for an available router or switch port if the TV area has weak Wi-Fi.',
      'Bring an HDMI cable. Google recommends a certified Ultra High Speed HDMI cable, sold separately.',
      'Select the correct input and finish setup. Test a familiar app, then verify the remote’s TV power and volume controls.'
    ]
  },
  {
    id:'roku',name:'Roku Streaming Stick+',group:'Product notes',icon:'tv',
    source:'https://support.roku.com/en-us/article/set-up-your-streaming-stickplus',
    diagrams:[['Behind the TV',['USB power','Roku Streaming Stick+','TV · HDMI input']]],
    steps:[
      'Check clearance before plugging the stick directly into the TV. If it will not fit, use an HDMI extender.',
      'Connect power and select the correct HDMI input. Follow the on-screen steps to connect to Wi-Fi and activate the device.',
      'Use a customer account for activation. Verify the remote controls the TV volume and that the customer can reopen a favorite app.'
    ]
  },
  {
    id:'26h1',name:'Windows 11 version 26H1',group:'Product notes',icon:'monitor',
    source:'https://learn.microsoft.com/windows/release-health/supported-versions-windows-client',
    diagrams:[['Identify the build',['Win + R','winver','26H1 · Build 28000']]],
    steps:[
      'Check the version and build number before troubleshooting an update.',
      'Windows 11 26H1 supports specific new hardware. A PC on 25H2 can be current without receiving 26H1.',
      'Use Windows Update for the installed version and compare the build with Microsoft’s release information.'
    ]
  }
]

export function showGuide(main,guide) {
  const diagrams=guide.diagrams.map(([title,devices])=>`<figure><figcaption>${title}</figcaption>
    <div class="wiring">${devices.map(device=>'<div>'+device+'</div>').join('<span aria-hidden="true"></span>')}</div></figure>`).join('')
  main.insertAdjacentHTML('beforeend',`<section class="panel guide">
    ${diagrams}
    <ol>${guide.steps.map((step,i)=>'<li><label><input type="checkbox" aria-label="Complete step '+(i+1)+'"><span>'+step+'</span></label></li>').join('')}</ol>
    <div class="actions"><a class="source" href="${guide.source}" target="_blank" rel="noopener">Manufacturer guide ${icon('external-link')}</a>
    ${guide.link ? '<a class="primary" href="#'+guide.link[0]+'">'+guide.link[1]+'</a>' : ''}</div>
    </section>`)
}
