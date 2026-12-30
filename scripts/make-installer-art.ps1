# Draws branded BMP images for the NSIS installer and uninstaller.
# Usage: powershell -NoProfile -ExecutionPolicy Bypass -File scripts/make-installer-art.ps1
Add-Type -AssemblyName System.Drawing

$outDir = Join-Path $PSScriptRoot "..\src-tauri\icons\installer"
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

function New-Brush([string]$hex, [int]$alpha = 255) {
    $c = [System.Drawing.ColorTranslator]::FromHtml($hex)
    return New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb($alpha, $c.R, $c.G, $c.B))
}

function Fill-Gradient($g, [int]$w, [int]$h, [string]$from, [string]$to, [float]$angle) {
    $rect = New-Object System.Drawing.Rectangle 0, 0, $w, $h
    $brush = New-Object System.Drawing.Drawing2D.LinearGradientBrush $rect, ([System.Drawing.ColorTranslator]::FromHtml($from)), ([System.Drawing.ColorTranslator]::FromHtml($to)), $angle
    $g.FillRectangle($brush, $rect)
    $brush.Dispose()
}

function Draw-Bars($g, [int]$x, [int]$y, [int]$barW, [int]$gap, [int[]]$heights) {
    $colors = @("#8b5cf6", "#7c6bf5", "#6f7df4", "#4fb8ee", "#22d3ee")
    for ($i = 0; $i -lt $heights.Length; $i++) {
        $h = [int]$heights[$i]
        $bx = [int]($x + $i * ($barW + $gap))
        $top = [int]($y - $h)
        $path = New-Object System.Drawing.Drawing2D.GraphicsPath
        $path.AddArc($bx, $top, $barW, $barW, 180, 180)
        $path.AddArc($bx, [int]($y - $barW), $barW, $barW, 0, 180)
        $path.CloseFigure()
        $brush = New-Object System.Drawing.SolidBrush ([System.Drawing.ColorTranslator]::FromHtml($colors[$i % $colors.Length]))
        $g.FillPath($brush, $path)
        $brush.Dispose()
        $path.Dispose()
    }
}

function New-Canvas([int]$w, [int]$h) {
    $bmp = New-Object System.Drawing.Bitmap $w, $h, ([System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
    Fill-Gradient $g $w $h "#0b0b10" "#151224" 45
    return @($bmp, $g)
}

function Draw-Glow($g, [int]$cx, [int]$cy, [int]$r, [string]$color, [int]$alpha) {
    $path = New-Object System.Drawing.Drawing2D.GraphicsPath
    $path.AddEllipse($cx - $r, $cy - $r, $r * 2, $r * 2)
    $brush = New-Object System.Drawing.Drawing2D.PathGradientBrush $path
    $c = [System.Drawing.ColorTranslator]::FromHtml($color)
    $brush.CenterColor = [System.Drawing.Color]::FromArgb($alpha, $c.R, $c.G, $c.B)
    $brush.SurroundColors = @([System.Drawing.Color]::FromArgb(0, $c.R, $c.G, $c.B))
    $g.FillPath($brush, $path)
    $brush.Dispose()
    $path.Dispose()
}

# Header 150x57 (installer)
$bmp, $g = New-Canvas 150 57
Draw-Glow $g 115 10 70 "#8b5cf6" 90
Draw-Bars $g 12 44 5 3 @(14, 26, 20, 32, 16)
$font = New-Object System.Drawing.Font "Bahnschrift", 15, ([System.Drawing.FontStyle]::Bold)
$textBrush = New-Object System.Drawing.SolidBrush ([System.Drawing.ColorTranslator]::FromHtml("#ffffff"))
$g.DrawString("vemSound", $font, $textBrush, 46, 12)
$small = New-Object System.Drawing.Font "Bahnschrift", 7, ([System.Drawing.FontStyle]::Regular)
$mutedBrush = New-Object System.Drawing.SolidBrush ([System.Drawing.ColorTranslator]::FromHtml("#b9b4d6"))
$g.DrawString("музыкальный плеер", $small, $mutedBrush, 47, 34)
$g.Dispose()
$bmp.Save((Join-Path $outDir "header.bmp"), [System.Drawing.Imaging.ImageFormat]::Bmp)
$bmp.Dispose()

# Header 150x57 (uninstaller)
$bmp, $g = New-Canvas 150 57
Draw-Glow $g 115 10 70 "#22d3ee" 70
Draw-Bars $g 12 44 5 3 @(18, 10, 28, 20, 30)
$g.DrawString("vemSound", $font, $textBrush, 46, 12)
$g.DrawString("удаление программы", $small, $mutedBrush, 47, 34)
$g.Dispose()
$bmp.Save((Join-Path $outDir "uninstaller-header.bmp"), [System.Drawing.Imaging.ImageFormat]::Bmp)
$bmp.Dispose()

# Sidebar 164x314 (welcome and finish pages)
$bmp, $g = New-Canvas 164 314
Draw-Glow $g 40 250 150 "#8b5cf6" 120
Draw-Glow $g 130 90 120 "#22d3ee" 70
Draw-Bars $g 30 138 12 7 @(26, 52, 38, 66, 32)
$big = New-Object System.Drawing.Font "Bahnschrift", 19, ([System.Drawing.FontStyle]::Bold)
$g.DrawString("vemSound", $big, $textBrush, 22, 160)
$tag = New-Object System.Drawing.Font "Bahnschrift", 10, ([System.Drawing.FontStyle]::Regular)
$g.DrawString("музыка без лишнего", $tag, $mutedBrush, 24, 204)
$tiny = New-Object System.Drawing.Font "Bahnschrift", 8, ([System.Drawing.FontStyle]::Regular)
$dimBrush = New-Object System.Drawing.SolidBrush ([System.Drawing.ColorTranslator]::FromHtml("#7c7899"))
$g.DrawString("Windows · офлайн", $tiny, $dimBrush, 24, 286)
$g.Dispose()
$bmp.Save((Join-Path $outDir "sidebar.bmp"), [System.Drawing.Imaging.ImageFormat]::Bmp)
$bmp.Dispose()

# PNG previews for quick review (not shipped)
$bmp = [System.Drawing.Image]::FromFile((Join-Path $outDir "sidebar.bmp"))
$png = Join-Path $env:TEMP "vemsound-sidebar-preview.png"
$bmp.Save($png, [System.Drawing.Imaging.ImageFormat]::Png)
$bmp.Dispose()
$bmp = [System.Drawing.Image]::FromFile((Join-Path $outDir "header.bmp"))
$png2 = Join-Path $env:TEMP "vemsound-header-preview.png"
$bmp.Save($png2, [System.Drawing.Imaging.ImageFormat]::Png)
$bmp.Dispose()

Write-Output "Saved installer art to $outDir"
