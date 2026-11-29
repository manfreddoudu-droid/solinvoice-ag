$ErrorActionPreference = "Stop"

if (-not (Get-Command anchor -ErrorAction SilentlyContinue)) {
  throw "Anchor CLI is required. Install Anchor 0.30.1, then rerun npm run deploy:devnet."
}
if (-not (Get-Command solana -ErrorAction SilentlyContinue)) {
  throw "Solana CLI is required. Install it and configure a devnet wallet before deployment."
}

$cluster = (& solana config get | Select-String "RPC URL").ToString()
if ($cluster -notmatch "devnet") { throw "Solana CLI is not configured for devnet. Run: solana config set --url devnet" }
$balanceText = (& solana balance -u devnet 2>&1 | Out-String)
if ($LASTEXITCODE -ne 0) { throw "Could not read the configured devnet deploy wallet balance: $balanceText" }
Write-Host "Configured deploy wallet balance: $balanceText"
$keypairPath = Join-Path $PSScriptRoot "..\target\deploy\solinvoice-keypair.json"
if (-not (Test-Path -LiteralPath $keypairPath)) { throw "Generated program keypair is missing at target/deploy/solinvoice-keypair.json." }
$programAddress = (& solana address -k $keypairPath).Trim()
Write-Host "Program address: $programAddress"
Write-Host "Building SolInvoice..."
& anchor build
if ($LASTEXITCODE -ne 0) { throw "Anchor build failed." }
Write-Host "Running Anchor tests..."
& anchor test
if ($LASTEXITCODE -ne 0) { throw "Anchor tests failed; deployment stopped." }
Write-Host "Deploying to Solana devnet..."
& anchor deploy --provider.cluster devnet
if ($LASTEXITCODE -ne 0) { throw "Devnet deploy failed. The program address above is not deployed." }
Write-Host "Deployed SolInvoice program ID: $programAddress"
Write-Host "Set NEXT_PUBLIC_PROGRAM_ID=$programAddress in your deployment environment."
