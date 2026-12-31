import {services} from './services.js'

export const tools = {
  wifi: ['Wi-Fi tester', 'Speed, latency and channel analysis'],
  remote: ['Remote codes', 'TV, audio and cable setup'],
  sku: ['Services', 'Best Buy pricing and SKUs'],
  card: ['Business card', 'Share your contact details'],
  pc: ['PC setup', 'Windows commands and shortcuts'],
  guides: ['Field guides', 'Wiring, setup and updates'],
  visit: ['Visit summary', 'Share results and a thank-you']
}

const windows = 'https://learn.microsoft.com/en-us/windows-server/administration/windows-commands/'
const account = 'https://support.microsoft.com/en-us/accounts-billing/manage/change-from-a-local-account-to-a-microsoft-account-in-windows'
const oobe = 'https://www.windowslatest.com/2025/10/07/microsoft-confirms-windows-11-to-require-microsoft-account-internet-during-oobe-tested/'
const commands = [
  ['local', 'Windows 11 local account', 'start ms-cxh:localonly', 'Older setup builds', 'During first setup, press Shift + F10 (or Fn + Shift + F10) and enter this in Command Prompt. Newer builds may block it. After setup, open Settings → Accounts → Your info → Sign in with a local account instead.', oobe],
  ['offline', 'Windows 11 offline setup', 'OOBE\\BYPASSNRO', 'Older setup builds', 'Run from Shift + F10 during setup. If supported, this restarts setup. Disconnect the network and look for “I don’t have internet”. Newer builds may lack this script.', oobe],
  ['account', 'Switch to a local account', 'ms-settings:yourinfo', 'Win + R', 'Choose “Sign in with a local account instead” and follow the prompts. Save open work first. Windows signs you out.', account],
  ['version', 'Windows version & build', 'winver', 'Win + R', 'Check the edition, release and build number before troubleshooting.'],
  ['info', 'System information', 'msinfo32', 'Win + R', 'Check the model, BIOS version, installed RAM and Secure Boot state.'],
  ['device', 'Device Manager', 'devmgmt.msc', 'Win + R', 'Look for warning icons and check the driver version under Properties.'],
  ['disk', 'Disk Management', 'diskmgmt.msc', 'Win + R', 'Check volumes and drive letters. Verify the disk before making changes.'],
  ['reliability', 'Reliability Monitor', 'perfmon /rel', 'Win + R', 'Match crash dates to updates and application failures.', windows + 'perfmon'],
  ['battery', 'Battery health report', 'powercfg /batteryreport /output "%TEMP%\\battery.html"', 'Command Prompt', 'Open %TEMP%\\battery.html in a browser. Compare full charge capacity with design capacity.', windows + 'powercfg'],
  ['network', 'IP configuration', 'ipconfig /all', 'Command Prompt', 'Check the adapter, default gateway, DHCP and DNS servers.', windows + 'ipconfig'],
  ['signal', 'Wi-Fi signal & link speed', 'netsh wlan show interfaces', 'Command Prompt', 'Check signal percentage, channel and receive/transmit rates. Link speed differs from internet speed.', windows + 'netsh-wlan'],
  ['scan', 'Nearby Wi-Fi networks', 'netsh wlan show networks mode=bssid', 'Command Prompt', 'Paste the output into Wi-Fi analyzer to compare 2.4 GHz channels. Windows may ask for location access.', windows + 'netsh-wlan'],
  ['dns', 'Clear DNS cache', 'ipconfig /flushdns', 'Command Prompt', 'Clear cached DNS records and retry the hostname.', windows + 'ipconfig'],
  ['repair', 'Repair Windows image', 'DISM /Online /Cleanup-Image /RestoreHealth', 'Admin terminal', 'Allow the repair to finish before running System File Checker. Windows may need an internet connection.'],
  ['sfc', 'System File Checker', 'sfc /scannow', 'Admin terminal', 'Scan protected Windows files and repair damaged copies. Review the result before restarting.', windows + 'sfc']
].map(([id, name, command, group, note, source]) => ({id, name, type:'pc', values:[command], group, note, source}))


export const entries = [...services, ...commands]
