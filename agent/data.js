export const tools = {
  wifi: ['Wi-Fi analyzer', 'Check speed, latency and channel overlap'],
  remote: ['TV remote codes', 'Find codes by TV brand'],
  sku: ['Service SKUs', 'Look up Best Buy services'],
  card: ['Business card', 'Share your contact info'],
  pc: ['PC setup codes', 'Windows commands and shortcuts']
}

const services = [
  ['8789297', 'Computer & tablet setup', 'In store', 'setup-for-your-computer-and-tablet'],
  ['9244711', 'Data backup or transfer', 'In store', 'data-backup-or-transfer-in-store'],
  ['7860102', 'Hardware installation', 'In store', 'hardware-installation-in-store/JCQ6WJ3SQ5'],
  ['6474846', 'New computer or tablet setup without data transfer', 'In home', 'new-computer-or-tablet-setup-without-data-transfer/JCQ6HQW56Q'],
  ['7857401', 'Virus removal & OS repair', 'In home', 'virus-removal-and-operating-system-repair/JCQ6WJ2WP9'],
  ['6929147', 'Home Wi-Fi setup', 'In home', 'home-wi-fi-setup'],
  ['6040400', 'Printer setup or troubleshooting', 'In home', 'printer-setup-or-troubleshooting'],
  ['6621710', 'TV unboxing & assembly, 55″ or smaller', 'In home', 'tv-basic-setup-55-or-smaller/JCQ6HK95Y3'],
  ['6621700', 'TV unboxing & assembly, 56″ to 90″', 'In home', 'tv-basic-setup-56-to-90/JCQ6HK9538'],
  ['6629013', 'TV basic mounting, 55″ or smaller', 'In home', 'tv-basic-mounting-55-or-smaller'],
  ['6629018', 'TV basic mounting, 56″ to 90″', 'In home', 'tv-basic-mounting-56-to-90/JCQ6HKTRGY'],
  ['3650558', 'Device diagnostic & repair', 'Remote', 'device-diagnostic-and-repair/JCQ66WSLFY'],
  ['1387187', 'Data backup or transfer', 'Remote', 'data-backup-or-transfer/JCQ6SP9Z7X'],
  ['3652556', 'Software setup & support', 'Remote', 'software-setup-and-support/JCQ66W9Q5W'],
  ['5577874', 'Network setup & support', 'Remote', 'network-setup-and-support/JCQ6QTKZV5'],
  ['3653033', 'Printer setup', 'Remote', 'printer-setup']
].map(([id, name, group, slug]) => ({
  id, name, group, type: 'sku', values: [id],
  source: 'https://www.bestbuy.com/product/' + slug + (slug.includes('/') ? '' : '/' + id + '?skuId=' + id)
}))

const insignia = 'Insignia NS-RMT5D21 / NS-RMT8D21'
const roku = 'Roku TV by remote provider'
const codes = {
  Samsung: '2051 1632 5386 5371',
  LG: '1840 1860 2731 1423 4397 2358 1749 4398 1753',
  Sony: '0810 4448 4189',
  TCL: '4398 2434 3183 5446 3879',
  Hisense: '3519 4740 4618 2183 5185 1660 3382',
  Vizio: '1758 3758 4905 5454 4723 2707 2757 3415 2512',
  Insignia: '2049 1780 4487 3227 5213 1564 1641 2184 1892 1423 1660 1963',
  Roku: '4398 4740',
  'onn.': '4398 5348 1709 3024 3078 5118',
  Panasonic: '1480 1291',
  Philips: '2800 1867 2372 3069 1454 3623 3396 1866 1744 4398 1963 1755 1365 1394',
  Sharp: '2360 1659 3519 3394 4740 4618 3720 4507 2214 4398',
  Toshiba: '2724 3945 5213 4885 5394',
  JVC: '1774 1601 3393 2321 2271 4107 4398 5182 4105 4053 1670 4367 1892 3879 4280 5228',
  Sanyo: '1142 1362 4168 4740 2049 4667 3488 1480 1564',
  Westinghouse: '1712 4797 3559 3382 4398 5173 4910 2293 3094 4139 3560 4635 2397 3908',
  Sceptre: '3899 4139 2528 5393',
  Hitachi: '1643 4398 5102 4455 2214 3382 3332 0679 5446'
}
const providers = {
  'Xfinity / Comcast': '11463 12409 12092 12434 12290 12292 11602',
  'Spectrum / Charter': '11564 387251 387 1566 268 0818 1756 11602 251 11756',
  'DIRECTV / AT&T': '12049 1398 11463 12183 10706 11756 1097 1346 10818',
  'DISH': '834 1756 645 556',
  'Cox': '2049 1756 12434 11756 2360',
  'Verizon Fios': '180',
  'GE': '2891',
  'onn.': '2891 3851 3201',
  'RCA / Voxx': '11564 12434 387 12049 11756 10818',
  'TiVo': '091 0091 0366 0011 0999'
}
function remotes(data, group, source, note) {
  return Object.entries(data).map(([brand, digits]) => ({
    type: 'remote', group, source, note, name: brand + (group === roku ? ' remote' : ' TV'),
    id: group === roku ? 'roku-' + brand : brand,
    values: digits.split(' ')
  }))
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

export const entries = [
  ...services,
  ...remotes(codes, insignia, 'https://files.bbystatic.com/COLuTZC9IL3IWnzmkWzfgg%3D%3D/Codes%2BManual', 'Turn on the TV. Press TV, then hold SETUP until the LED flashes twice. Enter a code and test Power and Volume. If needed, repeat with the next code.'),
  ...remotes(providers, roku, 'https://support.roku.com/article/universal-remote-codes-for-roku-tv-systems', 'Use the TV programming steps for your remote model. Try each code in order and check Power and Volume.'),
  ...commands
]
