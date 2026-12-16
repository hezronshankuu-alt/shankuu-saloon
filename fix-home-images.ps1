
$ErrorActionPreference = "Stop"

$file = "app\page.tsx"

# Create backup before editing
Copy-Item $file "app\page.tsx.backup" -Force

$content = [System.IO.File]::ReadAllText($file)

# Add image_url to the Service type
if ($content -notmatch 'image_url\??:') {
    $content = $content.Replace(
        "  sort_order: number;",
        "  sort_order: number;`r`n  image_url: string | null;"
    )
}

# Include image_url in Supabase query
$content = $content.Replace(
    '"id,name,description,price_tzs,duration_minutes,sort_order"',
    '"id,name,description,price_tzs,duration_minutes,sort_order,image_url"'
)

# Replace service icon with actual service image
$pattern = '(?s)<div className="service-icon">\s*\{.*?\}\s*</div>'

$replacement = @'
{service.image_url ? (
  <img
    src={service.image_url}
    alt={service.name}
    loading="lazy"
    style={{
      display: "block",
      width: "100%",
      height: 220,
      objectFit: "contain",
      background: "#f8f1e5",
      borderRadius: 10,
      marginBottom: 16,
    }}
  />
) : (
  <div className="service-icon">
    {["✂", "💇", "✨", "💅", "👁", "💄"][i % 6]}
  </div>
)}
'@

if ($content -notmatch $pattern) {
    throw "Service icon section not found. Original file is backed up."
}

$content = [regex]::Replace($content, $pattern, $replacement, 1)

[System.IO.File]::WriteAllText(
    $file,
    $content,
    [System.Text.UTF8Encoding]::new($false)
)

Write-Host "SUCCESS: Home Page service images updated!" -ForegroundColor Green
Write-Host "Backup saved as app\page.tsx.backup"
