
$ErrorActionPreference = "Stop"

$pagePath = "app\book\page.tsx"
$formPath = "app\book\booking-form.tsx"

# Update page.tsx
$page = [IO.File]::ReadAllText($pagePath)

if ($page -notmatch 'image_url') {
    $page = $page -replace 'duration_minutes:\s*number;\s*\}\[\]\s*=\s*\[\];',
        "duration_minutes: number;`r`n    image_url?: string | null;`r`n  }[] = [];"
}

$page = $page.Replace(
    '.select("id,name,price_tzs,duration_minutes")',
    '.select("id,name,price_tzs,duration_minutes,image_url")'
)

[IO.File]::WriteAllText($pagePath, $page, [Text.UTF8Encoding]::new($false))

# Update booking-form.tsx
$form = [IO.File]::ReadAllText($formPath)

if ($form -notmatch 'image_url\?:') {
    $form = [regex]::Replace(
        $form,
        '(duration_minutes:\s*number;)(\s*\};)',
        '$1' + "`r`n  image_url?: string | null;" + '$2',
        1
    )
}

$selectorPattern = '(?s)(</select>\s*</div>\s*)(\{isCustom\s*&&\s*\()'

if ($form -notmatch $selectorPattern) {
    throw "Could not locate service selector. No booking-form changes saved."
}

$selectorInsert = @'
$1{service?.image_url && (
  <div style={{ marginTop: 12 }}>
    <img
      src={service.image_url}
      alt={serviceLabel(service.name)}
      style={{
        display: "block",
        width: "100%",
        maxHeight: 320,
        objectFit: "contain",
        borderRadius: 10,
        background: "#f8f1e5",
      }}
    />
  </div>
)}
$2
'@

$form = [regex]::Replace($form, $selectorPattern, $selectorInsert, 1)

$summaryPattern = '(?s)(<h2>\s*)(\{\s*isPriceAfterBooking)'

if ($form -notmatch $summaryPattern) {
    throw "Could not locate booking summary."
}

$summaryInsert = @'
{service?.image_url && (
  <img
    src={service.image_url}
    alt={serviceLabel(service.name)}
    style={{
      display: "block",
      width: "100%",
      maxHeight: 260,
      objectFit: "contain",
      borderRadius: 10,
      marginBottom: 14,
      background: "#f8f1e5",
    }}
  />
)}
$1$2
'@

$form = [regex]::Replace($form, $summaryPattern, $summaryInsert, 1)

[IO.File]::WriteAllText($formPath, $form, [Text.UTF8Encoding]::new($false))

Write-Host "SUCCESS: Booking images updated!" -ForegroundColor Green
