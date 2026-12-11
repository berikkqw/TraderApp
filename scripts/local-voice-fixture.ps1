# Synthetic local TTS only: does not record the microphone.
Add-Type -AssemblyName System.Speech
$taskSpeaker = New-Object System.Speech.Synthesis.SpeechSynthesizer
$taskVoice = $taskSpeaker.GetInstalledVoices() | Where-Object { $_.Enabled -and $_.VoiceInfo.Culture.Name -eq 'en-US' } | Select-Object -First 1
if (-not $taskVoice) { throw 'An English Windows voice is required for this synthetic smoke test.' }
$taskSpeaker.SelectVoice($taskVoice.VoiceInfo.Name)
$taskWave = Join-Path (Get-Location).Path '.artifacts\local-voice.wav'
$taskSpeaker.SetOutputToWaveFile($taskWave)
$taskSpeaker.Speak('Hello Kaito. Please add a note to my calendar for tomorrow.')
$taskSpeaker.Dispose()
Write-Output 'Synthetic voice fixture created.'
