// build-rank-badges.swift: cuts the 11 rank badges out of Andrija's badge sheet
// (tools/rank-badges-sheet.webp, 2000 x 667) into <key>.png (256 x 256) and
// <key>-sm.png (96 x 96) for photos/ranks/. Rebuild them from the site root:
//
//   swiftc -O tools/build-rank-badges.swift -o /tmp/build-rank-badges
//   /tmp/build-rank-badges tools/rank-badges-sheet.webp /tmp/rank-badges [debug dir] [--no-glow]
//   python3 -I tools/repack-rank-badges.py /tmp/rank-badges photos/ranks
//
// The repack is lossless and makes the files about 13% smaller; those two
// steps give the files in photos/ranks/ byte for byte. After a real change,
// bump the badges' ?v= wherever they are named (js/ranked.js badgeUrl,
// html/ranked.html), because tools/publish.js does not look inside photos/ranks/.
// Needs macOS 14 or later (Vision's VNGenerateForegroundInstanceMaskRequest).
// One file made of six parts: imageio, regions, masks, cut, render and build,
// kept in one file so it builds with a single swiftc call.

// MARK: - imageio

// Small image helpers shared by the badge scripts: load any ImageIO format as
// straight (non-premultiplied) RGBA8, and write straight RGBA8 as PNG.
import Foundation
import CoreGraphics
import ImageIO
import Accelerate
import UniformTypeIdentifiers

struct RGBAImage {
    let width: Int
    let height: Int
    var pixels: [UInt8]   // straight RGBA, row-major, 4 bytes per pixel

    init(width: Int, height: Int, pixels: [UInt8]) {
        precondition(pixels.count == width * height * 4)
        self.width = width
        self.height = height
        self.pixels = pixels
    }

    init(width: Int, height: Int) {
        self.init(width: width, height: height, pixels: [UInt8](repeating: 0, count: width * height * 4))
    }
}

enum ImageIOError: Error, CustomStringConvertible {
    case cannotOpen(String)
    case cannotDecode(String)
    case cannotConvert(String)
    case cannotWrite(String)

    var description: String {
        switch self {
        case .cannotOpen(let p): return "cannot open \(p)"
        case .cannotDecode(let p): return "cannot decode \(p)"
        case .cannotConvert(let p): return "cannot convert \(p) to RGBA8"
        case .cannotWrite(let p): return "cannot write \(p)"
        }
    }
}

func loadCGImage(_ path: String) throws -> CGImage {
    let url = URL(fileURLWithPath: path)
    guard let source = CGImageSourceCreateWithURL(url as CFURL, nil) else { throw ImageIOError.cannotOpen(path) }
    let options = [kCGImageSourceShouldCache: true] as CFDictionary
    guard let image = CGImageSourceCreateImageAtIndex(source, 0, options) else { throw ImageIOError.cannotDecode(path) }
    return image
}

/// Decodes to straight RGBA8 in sRGB. vImage converts from whatever layout ImageIO
/// handed back without premultiplying, so low-alpha colours are not quantised.
func loadRGBA(_ path: String) throws -> RGBAImage {
    let cg = try loadCGImage(path)
    return try rgbaFromCGImage(cg, name: path)
}

func rgbaFromCGImage(_ cg: CGImage, name: String) throws -> RGBAImage {
    guard var format = vImage_CGImageFormat(
        bitsPerComponent: 8, bitsPerPixel: 32,
        colorSpace: CGColorSpace(name: CGColorSpace.sRGB)!,
        bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.last.rawValue),
        renderingIntent: .defaultIntent) else { throw ImageIOError.cannotConvert(name) }
    var buffer = vImage_Buffer()
    let err = vImageBuffer_InitWithCGImage(&buffer, &format, nil, cg, vImage_Flags(kvImageNoFlags))
    guard err == kvImageNoError else { throw ImageIOError.cannotConvert(name) }
    defer { free(buffer.data) }
    let w = Int(buffer.width), h = Int(buffer.height)
    var pixels = [UInt8](repeating: 0, count: w * h * 4)
    let src = buffer.data.assumingMemoryBound(to: UInt8.self)
    for y in 0..<h {
        let row = src + y * buffer.rowBytes
        for i in 0..<(w * 4) { pixels[y * w * 4 + i] = row[i] }
    }
    return RGBAImage(width: w, height: h, pixels: pixels)
}

func cgImage(from img: RGBAImage, premultiplied: Bool = false) -> CGImage {
    let data = Data(img.pixels) as CFData
    let provider = CGDataProvider(data: data)!
    let info = premultiplied ? CGImageAlphaInfo.premultipliedLast : CGImageAlphaInfo.last
    return CGImage(width: img.width, height: img.height, bitsPerComponent: 8, bitsPerPixel: 32,
                   bytesPerRow: img.width * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!,
                   bitmapInfo: CGBitmapInfo(rawValue: info.rawValue), provider: provider,
                   decode: nil, shouldInterpolate: true, intent: .defaultIntent)!
}

func savePNG(_ img: RGBAImage, to path: String) throws {
    let url = URL(fileURLWithPath: path)
    guard let dest = CGImageDestinationCreateWithURL(url as CFURL, UTType.png.identifier as CFString, 1, nil) else {
        throw ImageIOError.cannotWrite(path)
    }
    CGImageDestinationAddImage(dest, cgImage(from: img), nil)
    guard CGImageDestinationFinalize(dest) else { throw ImageIOError.cannotWrite(path) }
}

/// Greyscale plane (0...1 floats) saved as an opaque PNG, for looking at masks.
func savePlane(_ plane: [Float], width: Int, height: Int, to path: String) throws {
    var out = RGBAImage(width: width, height: height)
    for i in 0..<(width * height) {
        let v = UInt8(max(0, min(255, (plane[i] * 255).rounded())))
        out.pixels[i * 4] = v
        out.pixels[i * 4 + 1] = v
        out.pixels[i * 4 + 2] = v
        out.pixels[i * 4 + 3] = 255
    }
    try savePNG(out, to: path)
}

extension RGBAImage {
    func crop(x: Int, y: Int, width cw: Int, height ch: Int) -> RGBAImage {
        var out = RGBAImage(width: cw, height: ch)
        for yy in 0..<ch {
            let sy = y + yy
            guard sy >= 0 && sy < height else { continue }
            for xx in 0..<cw {
                let sx = x + xx
                guard sx >= 0 && sx < width else { continue }
                let s = (sy * width + sx) * 4, d = (yy * cw + xx) * 4
                out.pixels[d] = pixels[s]
                out.pixels[d + 1] = pixels[s + 1]
                out.pixels[d + 2] = pixels[s + 2]
                out.pixels[d + 3] = pixels[s + 3]
            }
        }
        return out
    }

    /// Straight-alpha "over" onto an opaque colour; returns an opaque image.
    func flattened(onR r: Float, g: Float, b: Float) -> RGBAImage {
        var out = RGBAImage(width: width, height: height)
        for i in 0..<(width * height) {
            let a = Float(pixels[i * 4 + 3]) / 255
            out.pixels[i * 4] = UInt8((Float(pixels[i * 4]) * a + r * (1 - a)).rounded())
            out.pixels[i * 4 + 1] = UInt8((Float(pixels[i * 4 + 1]) * a + g * (1 - a)).rounded())
            out.pixels[i * 4 + 2] = UInt8((Float(pixels[i * 4 + 2]) * a + b * (1 - a)).rounded())
            out.pixels[i * 4 + 3] = 255
        }
        return out
    }

    func alphaPlane() -> [Float] {
        (0..<(width * height)).map { Float(pixels[$0 * 4 + 3]) / 255 }
    }
}

// MARK: - regions

// Where each emblem sits on Andrija's 2000 x 667 badge sheet.
//
// window: the emblem's own column range (half-way to its neighbours) and the
// rows above its name. Everything outside is left out, so no neighbour, name
// or caption can leak in. The bright extents were measured with bin/extent
// (max channel >= 90) and are only used to check the cut.
struct Region {
    let key: String
    let x0: Int, x1: Int      // window columns, inclusive
    let y0: Int, y1: Int      // window rows, inclusive (y1 is just above the name)
}

let regions: [Region] = [
    Region(key: "unranked", x0: 40, x1: 396, y0: 0, y1: 239),
    Region(key: "bronze", x0: 397, x1: 713, y0: 0, y1: 239),
    Region(key: "silver", x0: 714, x1: 1015, y0: 0, y1: 239),
    Region(key: "gold", x0: 1016, x1: 1320, y0: 0, y1: 239),
    Region(key: "platinum", x0: 1321, x1: 1622, y0: 0, y1: 239),
    Region(key: "emerald", x0: 1623, x1: 1960, y0: 0, y1: 239),
    Region(key: "diamond", x0: 40, x1: 415, y0: 280, y1: 544),
    Region(key: "master", x0: 416, x1: 774, y0: 280, y1: 544),
    Region(key: "grandmaster", x0: 775, x1: 1147, y0: 280, y1: 544),
    Region(key: "universal", x0: 1148, x1: 1534, y0: 280, y1: 544),
    Region(key: "olympian", x0: 1535, x1: 1960, y0: 280, y1: 544),
]

// MARK: - masks

// Mask and field helpers for the badge cut: Vision's subject mask, distance
// transforms, blurs, connected components, and a marker watershed.
import Foundation
import CoreGraphics
import Vision
import CoreVideo

// MARK: - Vision

/// Vision's foreground instance mask for the whole image (all instances), as
/// 0...1 floats at the image's own size.
func visionForegroundMask(_ img: RGBAImage) throws -> [Float] {
    let handler = VNImageRequestHandler(cgImage: cgImage(from: img), options: [:])
    let request = VNGenerateForegroundInstanceMaskRequest()
    try handler.perform([request])
    guard let observation = request.results?.first else {
        return [Float](repeating: 0, count: img.width * img.height)
    }
    let buffer = try observation.generateScaledMaskForImage(forInstances: observation.allInstances, from: handler)
    CVPixelBufferLockBaseAddress(buffer, .readOnly)
    defer { CVPixelBufferUnlockBaseAddress(buffer, .readOnly) }
    let w = CVPixelBufferGetWidth(buffer), h = CVPixelBufferGetHeight(buffer)
    guard w == img.width, h == img.height, let base = CVPixelBufferGetBaseAddress(buffer) else {
        throw ImageIOError.cannotConvert("vision mask size \(w)x\(h) for \(img.width)x\(img.height)")
    }
    let rowBytes = CVPixelBufferGetBytesPerRow(buffer)
    var out = [Float](repeating: 0, count: w * h)
    for y in 0..<h {
        let row = (base + y * rowBytes).assumingMemoryBound(to: Float.self)
        for x in 0..<w { out[y * w + x] = row[x] }
    }
    return out
}

/// Bilinear 2x (or n x) enlargement, used to give Vision more pixels to work with.
func enlarged(_ img: RGBAImage, by f: Int) -> RGBAImage {
    var out = RGBAImage(width: img.width * f, height: img.height * f)
    for y in 0..<out.height {
        let sy = (Float(y) + 0.5) / Float(f) - 0.5
        let y0 = max(0, min(img.height - 1, Int(sy.rounded(.down)))), y1 = min(img.height - 1, y0 + 1)
        let fy = max(0, min(1, sy - Float(y0)))
        for x in 0..<out.width {
            let sx = (Float(x) + 0.5) / Float(f) - 0.5
            let x0 = max(0, min(img.width - 1, Int(sx.rounded(.down)))), x1 = min(img.width - 1, x0 + 1)
            let fx = max(0, min(1, sx - Float(x0)))
            for c in 0..<4 {
                let a = Float(img.pixels[(y0 * img.width + x0) * 4 + c]), b = Float(img.pixels[(y0 * img.width + x1) * 4 + c])
                let d = Float(img.pixels[(y1 * img.width + x0) * 4 + c]), e = Float(img.pixels[(y1 * img.width + x1) * 4 + c])
                let v = (a * (1 - fx) + b * fx) * (1 - fy) + (d * (1 - fx) + e * fx) * fy
                out.pixels[(y * out.width + x) * 4 + c] = UInt8(max(0, min(255, v.rounded())))
            }
        }
    }
    return out
}

/// Area-average a mask made at n x back to the original size.
func shrunk(_ mask: [Float], width: Int, height: Int, by f: Int) -> [Float] {
    let bw = width * f
    var out = [Float](repeating: 0, count: width * height)
    for y in 0..<height {
        for x in 0..<width {
            var s: Float = 0
            for dy in 0..<f { for dx in 0..<f { s += mask[(y * f + dy) * bw + x * f + dx] } }
            out[y * width + x] = s / Float(f * f)
        }
    }
    return out
}

// MARK: - Distance transform (exact Euclidean, Felzenszwalb and Huttenlocher)

private func edt1D(_ f: [Float], _ n: Int) -> [Float] {
    var d = [Float](repeating: 0, count: n)
    var v = [Int](repeating: 0, count: n)
    var z = [Float](repeating: 0, count: n + 1)
    var k = 0
    v[0] = 0
    z[0] = -Float.infinity
    z[1] = Float.infinity
    if n > 1 {
        for q in 1..<n {
            var s: Float
            repeat {
                let p = v[k]
                s = ((f[q] + Float(q * q)) - (f[p] + Float(p * p))) / Float(2 * q - 2 * p)
                if s <= z[k] { k -= 1 } else { break }
            } while k >= 0
            k += 1
            v[k] = q
            z[k] = s
            z[k + 1] = Float.infinity
        }
    }
    k = 0
    for q in 0..<n {
        while z[k + 1] < Float(q) { k += 1 }
        let p = v[k]
        d[q] = Float((q - p) * (q - p)) + f[p]
    }
    return d
}

/// Distance from every pixel to the nearest `true` pixel (0 on true pixels).
func distanceTo(_ mask: [Bool], width w: Int, height h: Int) -> [Float] {
    let big: Float = 1e12
    var g = mask.map { $0 ? Float(0) : big }
    var col = [Float](repeating: 0, count: h)
    for x in 0..<w {
        for y in 0..<h { col[y] = g[y * w + x] }
        let d = edt1D(col, h)
        for y in 0..<h { g[y * w + x] = d[y] }
    }
    var row = [Float](repeating: 0, count: w)
    for y in 0..<h {
        for x in 0..<w { row[x] = g[y * w + x] }
        let d = edt1D(row, w)
        for x in 0..<w { g[y * w + x] = d[x].squareRoot() }
    }
    return g
}

// MARK: - Blur

func gaussianKernel(_ sigma: Float) -> [Float] {
    let r = max(1, Int((sigma * 3).rounded(.up)))
    var k = (-r...r).map { exp(-Float($0 * $0) / (2 * sigma * sigma)) }
    let s = k.reduce(0, +)
    k = k.map { $0 / s }
    return k
}

/// Separable Gaussian blur with clamped edges.
func blurred(_ p: [Float], width w: Int, height h: Int, sigma: Float) -> [Float] {
    if sigma <= 0 { return p }
    let k = gaussianKernel(sigma), r = k.count / 2
    var tmp = [Float](repeating: 0, count: w * h)
    for y in 0..<h {
        for x in 0..<w {
            var s: Float = 0
            for i in -r...r { s += k[i + r] * p[y * w + min(w - 1, max(0, x + i))] }
            tmp[y * w + x] = s
        }
    }
    var out = [Float](repeating: 0, count: w * h)
    for y in 0..<h {
        for x in 0..<w {
            var s: Float = 0
            for i in -r...r { s += k[i + r] * tmp[min(h - 1, max(0, y + i)) * w + x] }
            out[y * w + x] = s
        }
    }
    return out
}

/// Weighted (normalised) blur of a 3-channel field: the local average of the
/// pixels that carry weight. `fallback` is used where no weight is near.
func normalisedBlur(_ rgb: [[Float]], weights: [Float], width w: Int, height h: Int, sigma: Float) -> (field: [[Float]], support: [Float]) {
    let support = blurred(weights, width: w, height: h, sigma: sigma)
    var field: [[Float]] = []
    for c in 0..<3 {
        let weighted = (0..<(w * h)).map { rgb[c][$0] * weights[$0] }
        let b = blurred(weighted, width: w, height: h, sigma: sigma)
        field.append((0..<(w * h)).map { support[$0] > 1e-6 ? b[$0] / support[$0] : 0 })
    }
    return (field, support)
}

// MARK: - Connected components

/// Labels 4- or 8-connected components of `true` pixels; 0 = background.
func components(_ mask: [Bool], width w: Int, height h: Int, eight: Bool) -> (labels: [Int32], sizes: [Int]) {
    var labels = [Int32](repeating: 0, count: w * h)
    var sizes = [0]
    var stack: [Int] = []
    var next: Int32 = 1
    let n4 = [(1, 0), (-1, 0), (0, 1), (0, -1)]
    let n8 = n4 + [(1, 1), (1, -1), (-1, 1), (-1, -1)]
    let nbrs = eight ? n8 : n4
    for start in 0..<(w * h) where mask[start] && labels[start] == 0 {
        labels[start] = next
        stack.append(start)
        var size = 0
        while let i = stack.popLast() {
            size += 1
            let x = i % w, y = i / w
            for (dx, dy) in nbrs {
                let nx = x + dx, ny = y + dy
                guard nx >= 0, ny >= 0, nx < w, ny < h else { continue }
                let j = ny * w + nx
                if mask[j] && labels[j] == 0 {
                    labels[j] = next
                    stack.append(j)
                }
            }
        }
        sizes.append(size)
        next += 1
    }
    return (labels, sizes)
}

/// Fills every hole: a background region that does not touch the image border.
func holesFilled(_ mask: [Bool], width w: Int, height h: Int) -> [Bool] {
    let background = mask.map { !$0 }
    let (labels, sizes) = components(background, width: w, height: h, eight: false)
    var touches = [Bool](repeating: false, count: sizes.count)
    for x in 0..<w {
        touches[Int(labels[x])] = true
        touches[Int(labels[(h - 1) * w + x])] = true
    }
    for y in 0..<h {
        touches[Int(labels[y * w])] = true
        touches[Int(labels[y * w + w - 1])] = true
    }
    return (0..<(w * h)).map { mask[$0] || (labels[$0] != 0 && !touches[Int(labels[$0])]) }
}

/// Drops `true` components smaller than `minSize` pixels.
func smallPartsRemoved(_ mask: [Bool], width w: Int, height h: Int, minSize: Int) -> [Bool] {
    let (labels, sizes) = components(mask, width: w, height: h, eight: true)
    return (0..<(w * h)).map { mask[$0] && sizes[Int(labels[$0])] >= minSize }
}

// MARK: - Marker watershed

private struct Heap {
    private var keys: [Float] = []
    private var order: [Int] = []
    private var items: [(Int, UInt8)] = []
    private var counter = 0
    var isEmpty: Bool { items.isEmpty }

    private func less(_ a: Int, _ b: Int) -> Bool {
        keys[a] < keys[b] || (keys[a] == keys[b] && order[a] < order[b])
    }

    private mutating func swapAt(_ a: Int, _ b: Int) {
        keys.swapAt(a, b); order.swapAt(a, b); items.swapAt(a, b)
    }

    mutating func push(_ key: Float, _ item: (Int, UInt8)) {
        keys.append(key); order.append(counter); items.append(item)
        counter += 1
        var i = items.count - 1
        while i > 0 {
            let p = (i - 1) / 2
            if less(i, p) { swapAt(i, p); i = p } else { break }
        }
    }

    mutating func pop() -> (Int, UInt8)? {
        guard !items.isEmpty else { return nil }
        let top = items[0]
        let last = items.count - 1
        swapAt(0, last)
        keys.removeLast(); order.removeLast(); items.removeLast()
        var i = 0
        while true {
            let l = 2 * i + 1, r = l + 1
            var m = i
            if l < items.count && less(l, m) { m = l }
            if r < items.count && less(r, m) { m = r }
            if m == i { break }
            swapAt(i, m)
            i = m
        }
        return top
    }
}

/// Meyer flooding: grows the labelled markers (1 = inside, 2 = outside) over the
/// unlabelled pixels in order of `relief`, so the two meet on its ridges.
func watershed(markers: [UInt8], relief: [Float], width w: Int, height h: Int) -> [UInt8] {
    var labels = markers
    var heap = Heap()
    let nbrs = [(1, 0), (-1, 0), (0, 1), (0, -1)]
    for i in 0..<(w * h) where labels[i] != 0 {
        let x = i % w, y = i / w
        for (dx, dy) in nbrs {
            let nx = x + dx, ny = y + dy
            guard nx >= 0, ny >= 0, nx < w, ny < h else { continue }
            let j = ny * w + nx
            if labels[j] == 0 { heap.push(relief[j], (j, labels[i])) }
        }
    }
    while let (i, label) = heap.pop() {
        if labels[i] != 0 { continue }
        labels[i] = label
        let x = i % w, y = i / w
        for (dx, dy) in nbrs {
            let nx = x + dx, ny = y + dy
            guard nx >= 0, ny >= 0, nx < w, ny < h else { continue }
            let j = ny * w + nx
            if labels[j] == 0 { heap.push(relief[j], (j, label)) }
        }
    }
    return labels
}

// MARK: - Small math

@inline(__always) func smoothstep(_ e0: Float, _ e1: Float, _ x: Float) -> Float {
    let t = max(0, min(1, (x - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)
}

@inline(__always) func clamp01(_ x: Float) -> Float { max(0, min(1, x)) }

// MARK: - cut

// Cuts one emblem out of the sheet.
//
//  1. Vision's subject mask (VNGenerateForegroundInstanceMaskRequest) on the
//     crop over white, at 1x and 2x.
//  2. Edge-aware material mask: a watershed on the colour gradient between
//     bright seeds (the metal and gems) and dark seeds (the smoke). It finds
//     pieces Vision leaves out (Olympian's laurels, small wings) and never
//     takes the soft glow, because the gradient ridge is the piece's edge.
//  3. The dark plate behind the gem: pixels the pieces surround on nearly all
//     sides (ray casting), which also fills the holes Vision leaves there.
//  4. The outline is snapped to the image's own edge with a second watershed
//     in a thin band; where emblem and smoke have no contrast (plate edges)
//     the smoothed outline is kept.
//  5. Sub-pixel coverage on the edge and cleaned edge colours, so there is no
//     dark or grey rim.
import Foundation

/// The page colour the badges are judged on (violet look --bg).
let pageColour: (Float, Float, Float) = (34, 31, 30)

struct Cut {
    let key: String
    let width: Int, height: Int
    let alpha: [Float]                   // coverage field; rendering keeps alpha >= 0.5
    let colour: [[Float]]                // straight sRGB 0...255, cleaned at the edge
    let box: (x0: Float, y0: Float, x1: Float, y1: Float)   // of the solid mask, crop pixels
    let report: CutReport
}

struct CutReport {
    var visionPixels = 0
    var finalPixels = 0
    var materialOnly = 0          // final pixels found only by the edge-aware material mask
    var plateOnly = 0             // final pixels added by the rebuilt plate or by filling enclosed holes
    var lowContrastEdge = 0
    var snappedEdge = 0

    var fallbackShare: Double {
        finalPixels == 0 ? 0 : Double(materialOnly + plateOnly) / Double(finalPixels)
    }
}

struct CutSettings {
    var brightSeed: Float = 110          // luminance at or above: surely emblem
    var darkSeed: Float = 45             // luminance at or below: surely smoke (for the material mask)
    var minPart = 40                     // smaller islands are dropped
    var markerDepth: Float = 3           // band half-width for snapping the outline
    var lowContrast: Float = 34          // below this |F - B| the image edge is not trusted
    var plate = false                    // rebuild the dark plate behind the gem from enclosure
    var plateEnclosure: Float = 0.78     // share of rays that must hit the emblem
}

typealias Planes = [[Float]]

private func planes(_ img: RGBAImage) -> Planes {
    (0..<3).map { c in (0..<(img.width * img.height)).map { Float(img.pixels[$0 * 4 + c]) } }
}

@inline(__always) func luma(_ r: Float, _ g: Float, _ b: Float) -> Float { 0.2126 * r + 0.7152 * g + 0.0722 * b }

/// Colour gradient magnitude (Sobel on each channel, summed in quadrature).
func gradientMagnitude(_ rgb: Planes, width w: Int, height h: Int) -> [Float] {
    var g = [Float](repeating: 0, count: w * h)
    for c in 0..<3 {
        let p = blurred(rgb[c], width: w, height: h, sigma: 0.7)
        for y in 0..<h {
            for x in 0..<w {
                func v(_ dx: Int, _ dy: Int) -> Float { p[min(h - 1, max(0, y + dy)) * w + min(w - 1, max(0, x + dx))] }
                let gx = (v(1, -1) + 2 * v(1, 0) + v(1, 1)) - (v(-1, -1) + 2 * v(-1, 0) + v(-1, 1))
                let gy = (v(-1, 1) + 2 * v(0, 1) + v(1, 1)) - (v(-1, -1) + 2 * v(0, -1) + v(1, -1))
                g[y * w + x] += (gx * gx + gy * gy) / 16
            }
        }
    }
    return g.map { $0.squareRoot() }
}

// MARK: - Steps

private func visionUnion(_ crop: RGBAImage, key: String, debugDir: String?) throws -> [Bool] {
    let w = crop.width, h = crop.height
    let onWhite = crop.flattened(onR: 255, g: 255, b: 255)
    let runs: [(String, () throws -> [Float])] = [
        ("white-1x", { try visionForegroundMask(onWhite) }),
        ("white-2x", { shrunk(try visionForegroundMask(enlarged(onWhite, by: 2)), width: w, height: h, by: 2) }),
    ]
    var union = [Bool](repeating: false, count: w * h)
    for (name, run) in runs {
        let m = try run()
        for i in 0..<(w * h) where m[i] >= 0.5 { union[i] = true }
        if let dir = debugDir { try savePlane(m, width: w, height: h, to: "\(dir)/\(key)-vision-\(name).png") }
    }
    return union
}

/// Edge-aware material: watershed between bright and dark seeds on the gradient.
private func materialMask(_ rgb: Planes, relief: [Float], width w: Int, height h: Int, settings: CutSettings) -> [Bool] {
    let n = w * h
    let y = (0..<n).map { luma(rgb[0][$0], rgb[1][$0], rgb[2][$0]) }
    let bright = smallPartsRemoved(y.map { $0 >= settings.brightSeed }, width: w, height: h, minSize: 12)
    var markers = [UInt8](repeating: 0, count: n)
    for i in 0..<n {
        if bright[i] { markers[i] = 1 } else if y[i] <= settings.darkSeed { markers[i] = 2 }
    }
    // The crop border is always smoke.
    for x in 0..<w { markers[x] = 2; markers[(h - 1) * w + x] = 2 }
    for yy in 0..<h { markers[yy * w] = 2; markers[yy * w + w - 1] = 2 }
    let shed = watershed(markers: markers, relief: relief, width: w, height: h)
    return smallPartsRemoved(shed.map { $0 == 1 }, width: w, height: h, minSize: 25)
}

/// Share of 48 rays (up to `reach` px) from each free pixel that hit `blockers`.
private func enclosure(_ blockers: [Bool], width w: Int, height h: Int, reach: Float) -> [Float] {
    var minX = w, maxX = -1, minY = h, maxY = -1
    for i in 0..<(w * h) where blockers[i] {
        minX = min(minX, i % w); maxX = max(maxX, i % w); minY = min(minY, i / w); maxY = max(maxY, i / w)
    }
    var out = [Float](repeating: 0, count: w * h)
    guard maxX >= 0 else { return out }
    let rays = 48
    let dirs = (0..<rays).map { k -> (Float, Float) in
        let t = Float(k) * 2 * .pi / Float(rays)
        return (cos(t), sin(t))
    }
    for y in minY...maxY {
        for x in minX...maxX where !blockers[y * w + x] {
            var hits = 0
            for (dx, dy) in dirs {
                var t: Float = 1
                while t <= reach {
                    let sx = Int((Float(x) + 0.5 + dx * t).rounded(.down)), sy = Int((Float(y) + 0.5 + dy * t).rounded(.down))
                    if sx < 0 || sy < 0 || sx >= w || sy >= h { break }
                    if blockers[sy * w + sx] { hits += 1; break }
                    t += 1
                }
            }
            out[y * w + x] = Float(hits) / Float(rays)
        }
    }
    return out
}

/// The horizontal span of the top piece (the chevron over the gem): the plate
/// sits under it. Found as the bright part reaching highest near the centre line.
private func chevronSpan(_ material: [Bool], width w: Int, height h: Int) -> (Int, Int, Int)? {
    var minX = w, maxX = -1
    for i in 0..<(w * h) where material[i] { minX = min(minX, i % w); maxX = max(maxX, i % w) }
    guard maxX >= 0 else { return nil }
    let cx = (minX + maxX) / 2
    let (labels, sizes) = components(material, width: w, height: h, eight: true)
    var best: Int32 = 0, bestTop = h
    for i in 0..<(w * h) where labels[i] != 0 && abs(i % w - cx) <= 10 && sizes[Int(labels[i])] >= 200 {
        if i / w < bestTop { bestTop = i / w; best = labels[i] }
    }
    guard best != 0 else { return nil }
    var x0 = w, x1 = -1
    for i in 0..<(w * h) where labels[i] == best { x0 = min(x0, i % w); x1 = max(x1, i % w) }
    return (x0, x1, bestTop)
}

/// The dark plate behind the gem: free pixels under the chevron that the
/// emblem encloses, as one smooth region (specks dropped, outline softened).
/// Notches between the wings lie outside the chevron's span and stay open.
private func plateMask(_ blockers: [Bool], material: [Bool], width w: Int, height h: Int, reach: Float,
                       threshold: Float, debug: String?) throws -> [Bool] {
    let e = enclosure(blockers, width: w, height: h, reach: reach)
    if let path = debug { try savePlane(e, width: w, height: h, to: path) }
    guard let (x0, x1, top) = chevronSpan(material, width: w, height: h) else { return blockers }
    var plate = (0..<(w * h)).map { i -> Bool in
        let x = i % w, y = i / w
        return !blockers[i] && e[i] >= threshold && x >= x0 - 2 && x <= x1 + 2 && y >= top
    }
    plate = smallPartsRemoved(plate, width: w, height: h, minSize: 150)
    let both = (0..<(w * h)).map { plate[$0] || blockers[$0] ? Float(1) : 0 }
    let soft = blurred(both, width: w, height: h, sigma: 1.5)
    // Keep the blockers exact; only the plate's own outline is softened.
    return (0..<(w * h)).map { blockers[$0] || (soft[$0] >= 0.5 && (plate[$0] || e[$0] >= threshold - 0.12)) }
}

// MARK: - The cut

func cutEmblem(sheet: RGBAImage, region: Region, settings: CutSettings, debugDir: String?) throws -> Cut {
    let w = region.x1 - region.x0 + 1, h = region.y1 - region.y0 + 1, n = w * h
    let crop = sheet.crop(x: region.x0, y: region.y0, width: w, height: h)
    let onPage = crop.flattened(onR: pageColour.0, g: pageColour.1, b: pageColour.2)
    let rgb = planes(onPage)
    let relief = gradientMagnitude(rgb, width: w, height: h)
    var report = CutReport()

    let vision = smallPartsRemoved(try visionUnion(crop, key: region.key, debugDir: debugDir), width: w, height: h, minSize: settings.minPart)
    report.visionPixels = vision.filter { $0 }.count
    let material = materialMask(rgb, relief: relief, width: w, height: h, settings: settings)

    var coarse = (0..<n).map { vision[$0] || material[$0] }
    coarse = smallPartsRemoved(coarse, width: w, height: h, minSize: settings.minPart)
    let pieces = coarse
    if settings.plate {
        let boxW = Float(region.x1 - region.x0)
        coarse = try plateMask(coarse, material: material, width: w, height: h, reach: boxW * 0.45,
                               threshold: settings.plateEnclosure, debug: debugDir.map { "\($0)/\(region.key)-enclosure.png" })
    }
    coarse = holesFilled(coarse, width: w, height: h)

    let solid = snappedOutline(coarse: coarse, rgb: rgb, relief: relief, width: w, height: h, settings: settings, report: &report)
    let (alpha, colour) = coverageAndColour(solid: solid, rgb: rgb, width: w, height: h, settings: settings)

    var minX = w, minY = h, maxX = -1, maxY = -1
    for i in 0..<n where solid[i] {
        let x = i % w, y = i / w
        minX = min(minX, x); maxX = max(maxX, x); minY = min(minY, y); maxY = max(maxY, y)
        report.finalPixels += 1
        if !vision[i] && material[i] { report.materialOnly += 1 }
        if !pieces[i] { report.plateOnly += 1 }
    }

    if let dir = debugDir {
        try savePlane(material.map { $0 ? 1 : 0 }, width: w, height: h, to: "\(dir)/\(region.key)-material.png")
        try savePlane(coarse.map { $0 ? 1 : 0 }, width: w, height: h, to: "\(dir)/\(region.key)-coarse.png")
        try savePlane(solid.map { $0 ? 1 : 0 }, width: w, height: h, to: "\(dir)/\(region.key)-solid.png")
        try savePlane(alpha, width: w, height: h, to: "\(dir)/\(region.key)-alpha.png")
        try savePNG(onPage, to: "\(dir)/\(region.key)-crop.png")
    }
    return Cut(key: region.key, width: w, height: h, alpha: alpha, colour: colour,
               box: (Float(minX), Float(minY), Float(maxX + 1), Float(maxY + 1)), report: report)
}

/// Watershed in a thin band around the coarse outline, so it lands on the
/// image's strongest edge; flat (low-contrast) stretches keep a smoothed line.
private func snappedOutline(coarse: [Bool], rgb: Planes, relief: [Float], width w: Int, height h: Int,
                            settings: CutSettings, report: inout CutReport) -> [Bool] {
    let n = w * h
    let dIn = distanceTo(coarse.map { !$0 }, width: w, height: h)
    let dOut = distanceTo(coarse, width: w, height: h)
    var markers = [UInt8](repeating: 0, count: n)
    for i in 0..<n {
        if coarse[i] && dIn[i] >= settings.markerDepth { markers[i] = 1 }
        if !coarse[i] && dOut[i] >= settings.markerDepth { markers[i] = 2 }
    }
    let shed = watershed(markers: markers, relief: relief, width: w, height: h)
    let fgW = (0..<n).map { coarse[$0] && dIn[$0] >= 2 ? Float(1) : 0 }
    let bgW = (0..<n).map { !coarse[$0] && dOut[$0] >= 2 ? Float(1) : 0 }
    let (fg, _) = normalisedBlur(rgb, weights: fgW, width: w, height: h, sigma: 2.5)
    let (bg, _) = normalisedBlur(rgb, weights: bgW, width: w, height: h, sigma: 3)
    let smoothCoarse = blurred(coarse.map { $0 ? Float(1) : 0 }, width: w, height: h, sigma: 1.6)
    var solid = coarse
    for i in 0..<n where coarse[i] ? dIn[i] < settings.markerDepth : dOut[i] < settings.markerDepth {
        let dr = fg[0][i] - bg[0][i], dg = fg[1][i] - bg[1][i], db = fg[2][i] - bg[2][i]
        let contrast = (dr * dr + dg * dg + db * db).squareRoot()
        if contrast < settings.lowContrast {
            solid[i] = smoothCoarse[i] >= 0.5
            report.lowContrastEdge += 1
        } else {
            solid[i] = shed[i] == 1
            if solid[i] != coarse[i] { report.snappedEdge += 1 }
        }
    }
    solid = smallPartsRemoved(solid, width: w, height: h, minSize: settings.minPart)
    return holesFilled(solid, width: w, height: h)
}

/// Sub-pixel coverage on the edge and edge colours cleaned of smoke.
private func coverageAndColour(solid: [Bool], rgb: Planes, width w: Int, height h: Int,
                               settings: CutSettings) -> ([Float], Planes) {
    let n = w * h
    let sIn = distanceTo(solid.map { !$0 }, width: w, height: h)
    let sOut = distanceTo(solid, width: w, height: h)
    let innerW = (0..<n).map { solid[$0] && sIn[$0] >= 1.5 ? Float(1) : 0 }
    let outerW = (0..<n).map { !solid[$0] && sOut[$0] >= 1.5 ? Float(1) : 0 }
    let (inside, _) = normalisedBlur(rgb, weights: innerW, width: w, height: h, sigma: 1.5)
    let (outside, _) = normalisedBlur(rgb, weights: outerW, width: w, height: h, sigma: 2)
    let edge = EdgeFields(solid: solid, depthIn: sIn, depthOut: sOut, inside: inside, outside: outside)
    let (alpha, contrast) = edgeCoverage(edge, rgb: rgb, width: w, height: h, settings: settings)
    var colour = cleanedEdgeColours(edge, contrast: contrast, rgb: rgb, width: w, height: h, settings: settings)
    colour = paddedOutward(colour, known: solid, width: w, height: h, steps: 4)
    return (alpha, colour)
}

private struct EdgeFields {
    let solid: [Bool]
    let depthIn: [Float], depthOut: [Float]      // distance to the other side, px
    let inside: Planes, outside: Planes          // local emblem and smoke colours
}

/// Coverage: the pixel mask, softened, then nudged (at most about half a pixel)
/// towards where each edge pixel's colour says the edge really is.
private func edgeCoverage(_ e: EdgeFields, rgb: Planes, width w: Int, height h: Int,
                          settings: CutSettings) -> ([Float], [Float]) {
    let n = w * h
    let soft = blurred(e.solid.map { $0 ? Float(1) : 0 }, width: w, height: h, sigma: 0.6)
    var alpha = soft
    var contrast = [Float](repeating: 0, count: n)
    for i in 0..<n where (e.solid[i] && e.depthIn[i] <= 1.5) || (!e.solid[i] && e.depthOut[i] <= 1.5) {
        let fr = e.inside[0][i] - e.outside[0][i], fg = e.inside[1][i] - e.outside[1][i], fb = e.inside[2][i] - e.outside[2][i]
        let len2 = fr * fr + fg * fg + fb * fb
        contrast[i] = len2.squareRoot()
        guard len2 > 1 else { continue }
        let ir = rgb[0][i] - e.outside[0][i], ig = rgb[1][i] - e.outside[1][i], ib = rgb[2][i] - e.outside[2][i]
        let projected = clamp01((ir * fr + ig * fg + ib * fb) / len2)
        let trust = smoothstep(settings.lowContrast - 8, settings.lowContrast + 16, contrast[i])
        let nudged = max(soft[i] - 0.35, min(soft[i] + 0.35, projected))
        alpha[i] = soft[i] + trust * (nudged - soft[i])
    }
    return (alpha, contrast)
}

/// An edge pixel is a blend of emblem and smoke. Give it the most emblem-like
/// colour found up to 2 px deeper inside, so no dark rim is left.
private func cleanedEdgeColours(_ e: EdgeFields, contrast: [Float], rgb: Planes, width w: Int, height h: Int,
                                settings: CutSettings) -> Planes {
    var colour = rgb
    let reach = 2
    for i in 0..<(w * h) where e.solid[i] && e.depthIn[i] <= 2 && contrast[i] >= settings.lowContrast - 8 {
        let x = i % w, y = i / w
        func distanceFromSmoke(_ j: Int) -> Float {
            let r = rgb[0][j] - e.outside[0][i], g = rgb[1][j] - e.outside[1][i], b = rgb[2][j] - e.outside[2][i]
            return (r * r + g * g + b * b).squareRoot()
        }
        let own = distanceFromSmoke(i)
        var best = i, bestDistance = own
        for dy in -reach...reach {
            for dx in -reach...reach where dx * dx + dy * dy <= reach * reach {
                let nx = x + dx, ny = y + dy
                guard nx >= 0, ny >= 0, nx < w, ny < h else { continue }
                let j = ny * w + nx
                guard e.solid[j], e.depthIn[j] > e.depthIn[i] else { continue }
                let d = distanceFromSmoke(j)
                if d > bestDistance { best = j; bestDistance = d }
            }
        }
        guard best != i, bestDistance > own * 1.08 else { continue }
        let t = clamp01((bestDistance - own) / max(bestDistance, 1) * 1.6)
        for c in 0..<3 { colour[c][i] = rgb[c][i] + t * (rgb[c][best] - rgb[c][i]) }
    }
    return colour
}

/// Edge padding: pixels outside take the average colour of their inside
/// neighbours, a ring at a time, so interpolation never pulls smoke in.
private func paddedOutward(_ colour: Planes, known start: [Bool], width w: Int, height h: Int, steps: Int) -> Planes {
    var colour = colour
    var known = start
    let neighbours = [(1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)]
    for _ in 0..<steps {
        var next = known
        for i in 0..<(w * h) where !known[i] {
            let x = i % w, y = i / w
            var sum: [Float] = [0, 0, 0], count: Float = 0
            for (dx, dy) in neighbours {
                let nx = x + dx, ny = y + dy
                guard nx >= 0, ny >= 0, nx < w, ny < h, known[ny * w + nx] else { continue }
                for c in 0..<3 { sum[c] += colour[c][ny * w + nx] }
                count += 1
            }
            guard count > 0 else { continue }
            for c in 0..<3 { colour[c][i] = sum[c] / count }
            next[i] = true
        }
        known = next
    }
    return colour
}

// MARK: - render

// Draws a cut emblem into a square at a given scale: every output pixel is
// sampled k x k times, a sample counts as emblem where the coverage field is
// at least one half (crisp, anti-aliased edges), and colours are averaged in
// linear light. An optional soft glow is drawn behind, in the emblem's own
// colours, from the emblem's shape.
import Foundation

@inline(__always) func linear(_ v: Float) -> Float {
    let c = max(0, min(255, v)) / 255
    return c <= 0.04045 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4)
}

@inline(__always) func srgb(_ l: Float) -> Float {
    let c = max(0, min(1, l))
    let v = c <= 0.0031308 ? c * 12.92 : 1.055 * pow(c, 1 / 2.4) - 0.055
    return v * 255
}

struct Placement {
    let size: Int          // output square, px
    let scale: Float       // output px per sheet px
    let centreX: Float     // emblem centre in crop pixel coordinates
    let centreY: Float
}

struct GlowStyle {
    let strength: Float    // peak opacity of the glow next to the emblem (0 = none)
    let radius: Float      // Gaussian sigma in output px at 256
}

/// Linear-light premultiplied RGBA layer at output size.
struct Layer {
    let size: Int
    var r: [Float], g: [Float], b: [Float], a: [Float]
    init(size: Int) {
        self.size = size
        r = [Float](repeating: 0, count: size * size); g = r; b = r; a = r
    }
}

func renderEmblem(_ cut: Cut, _ place: Placement, supersample k: Int) -> Layer {
    let w = cut.width, h = cut.height, n = place.size
    let lin = (0..<3).map { c in cut.colour[c].map { linear($0) } }
    var layer = Layer(size: n)
    let half = Float(n) / 2, inv = 1 / place.scale, k2 = Float(k * k)
    for oy in 0..<n {
        for ox in 0..<n {
            var pr: Float = 0, pg: Float = 0, pb: Float = 0, pa: Float = 0
            for j in 0..<k {
                for i in 0..<k {
                    let sx = place.centreX + (Float(ox) + (Float(i) + 0.5) / Float(k) - half) * inv - 0.5
                    let sy = place.centreY + (Float(oy) + (Float(j) + 0.5) / Float(k) - half) * inv - 0.5
                    let x0 = Int(sx.rounded(.down)), y0 = Int(sy.rounded(.down))
                    let fx = sx - Float(x0), fy = sy - Float(y0)
                    var a: Float = 0, s: Float = 0, r: Float = 0, g: Float = 0, b: Float = 0
                    for (dx, dy, wt) in [(0, 0, (1 - fx) * (1 - fy)), (1, 0, fx * (1 - fy)), (0, 1, (1 - fx) * fy), (1, 1, fx * fy)] {
                        let tx = x0 + dx, ty = y0 + dy
                        guard tx >= 0, ty >= 0, tx < w, ty < h else { continue }
                        let t = ty * w + tx
                        a += wt * cut.alpha[t]
                        let q = wt * cut.alpha[t]
                        s += q; r += q * lin[0][t]; g += q * lin[1][t]; b += q * lin[2][t]
                    }
                    guard a >= 0.5, s > 0 else { continue }
                    pr += r / s; pg += g / s; pb += b / s; pa += 1
                }
            }
            let o = oy * n + ox
            layer.a[o] = pa / k2
            layer.r[o] = pr / k2; layer.g[o] = pg / k2; layer.b[o] = pb / k2
        }
    }
    return layer
}

/// A gentle unsharp mask on the emblem's inside (sRGB, alpha-weighted, so the
/// transparent outside never leaks in). Edge pixels are left alone.
func sharpened(_ layer: Layer, amount: Float, sigma: Float) -> Layer {
    guard amount > 0 else { return layer }
    let n = layer.size, count = n * n
    let straight: [[Float]] = [layer.r, layer.g, layer.b].map { plane in
        (0..<count).map { layer.a[$0] > 1e-4 ? srgb(plane[$0] / layer.a[$0]) : 0 }
    }
    let weight = blurred(layer.a, width: n, height: n, sigma: sigma)
    var out = layer
    for c in 0..<3 {
        let premult = (0..<count).map { straight[c][$0] * layer.a[$0] }
        let mean = blurred(premult, width: n, height: n, sigma: sigma)
        for i in 0..<count where layer.a[i] >= 0.999 && weight[i] > 1e-3 {
            let v = straight[c][i]
            let sharp = linear(v + amount * (v - mean[i] / weight[i])) * layer.a[i]
            switch c {
            case 0: out.r[i] = sharp
            case 1: out.g[i] = sharp
            default: out.b[i] = sharp
            }
        }
    }
    return out
}

/// A soft glow: the emblem's own light, blurred and drawn under it. Bright
/// parts glow in their own colour and dark parts hardly at all, like light
/// added to a dark page. Alpha is the glow's strongest channel and the colour
/// is the light divided by it, so on the dark page it reads as added light.
func withGlow(_ emblem: Layer, _ style: GlowStyle) -> Layer {
    guard style.strength > 0 else { return emblem }
    let n = emblem.size
    let sigma = style.radius * Float(n) / 256
    let lr = blurred(emblem.r, width: n, height: n, sigma: sigma)
    let lg = blurred(emblem.g, width: n, height: n, sigma: sigma)
    let lb = blurred(emblem.b, width: n, height: n, sigma: sigma)
    var out = emblem
    for i in 0..<(n * n) {
        let r = style.strength * lr[i], g = style.strength * lg[i], b = style.strength * lb[i]
        let ga = min(1, max(r, g, b))
        guard ga > 1e-4 else { continue }
        let under = 1 - emblem.a[i]
        out.a[i] = emblem.a[i] + under * ga
        out.r[i] = emblem.r[i] + under * min(r, ga)
        out.g[i] = emblem.g[i] + under * min(g, ga)
        out.b[i] = emblem.b[i] + under * min(b, ga)
    }
    return out
}

func image(from layer: Layer) -> RGBAImage {
    let n = layer.size
    var img = RGBAImage(width: n, height: n)
    for i in 0..<(n * n) {
        let a = layer.a[i]
        guard a > 0.5 / 255 else { continue }
        img.pixels[i * 4] = UInt8(srgb(layer.r[i] / a).rounded())
        img.pixels[i * 4 + 1] = UInt8(srgb(layer.g[i] / a).rounded())
        img.pixels[i * 4 + 2] = UInt8(srgb(layer.b[i] / a).rounded())
        img.pixels[i * 4 + 3] = UInt8(min(255, (a * 255).rounded()))
    }
    return img
}

// MARK: - build

// build-rank-badges <sheet.webp> <out dir> [debug dir] [--no-glow]
//
// Cuts the 11 rank emblems out of Andrija's badge sheet into transparent PNGs:
// <key>.png (256 x 256) and <key>-sm.png (96 x 96). Every badge uses one common
// scale (so Olympian stays the largest, as drawn) and is centred on its own box.
import Foundation

let canvasMargin: Float = 10          // px of the 256 square kept clear around the widest badge
let sharpenSigma: Float = 0.8         // output px

struct OutputSize {
    let suffix: String
    let size: Int
    let supersample: Int              // samples per pixel along each axis
    let sharpen: Float                // unsharp-mask amount
}

let outputSizes = [
    OutputSize(suffix: "", size: 256, supersample: 4, sharpen: 0.4),
    OutputSize(suffix: "-sm", size: 96, supersample: 8, sharpen: 0.25),
]

/// Vision draws the dark plate behind the gem well for most badges; for Master
/// and Universal it leaves holes in it, so there the plate is rebuilt from what
/// the pieces enclose.
func settings(for key: String) -> CutSettings {
    var s = CutSettings()
    s.plate = ["master", "universal"].contains(key)
    return s
}

/// The art glows from Gold up, more with each rank. The glow is the emblem's
/// own light, so dark parts barely glow and bright parts glow in their colour.
let glowByRank: [String: Float] = [
    "unranked": 0, "bronze": 0, "silver": 0, "gold": 0.5, "platinum": 0.55, "emerald": 0.6,
    "diamond": 0.7, "master": 0.75, "grandmaster": 0.8, "universal": 0.85, "olympian": 0.9,
]
let glowRadius: Float = 3             // Gaussian sigma in px at 256

enum BuildError: Error, CustomStringConvertible {
    case usage
    case wrongSheet(Int, Int)

    var description: String {
        switch self {
        case .usage: return "usage: build-rank-badges <sheet.webp> <out dir> [debug dir] [--no-glow]"
        case .wrongSheet(let w, let h): return "expected the 2000 x 667 badge sheet, got \(w) x \(h)"
        }
    }
}

func runBuild(arguments: [String]) throws {
    let glow = !arguments.contains("--no-glow")
    let args = arguments.filter { !$0.hasPrefix("--") }
    guard args.count >= 2 else { throw BuildError.usage }
    let sheet = try loadRGBA(args[0])
    guard sheet.width == 2000, sheet.height == 667 else { throw BuildError.wrongSheet(sheet.width, sheet.height) }
    let outDir = args[1], debugDir = args.count > 2 ? args[2] : nil
    for dir in [outDir] + (debugDir.map { [$0] } ?? []) {
        try FileManager.default.createDirectory(atPath: dir, withIntermediateDirectories: true)
    }

    let cuts = try regions.map { try cutEmblem(sheet: sheet, region: $0, settings: settings(for: $0.key), debugDir: debugDir) }
    let widest = cuts.map { max($0.box.x1 - $0.box.x0, $0.box.y1 - $0.box.y0) }.max() ?? 1
    let scale256 = (256 - 2 * canvasMargin) / widest
    print(String(format: "common scale %.4f (widest emblem %.0f px on the sheet)", scale256, widest))
    for cut in cuts {
        try write(cut, scale256: scale256, glow: glow ? glowByRank[cut.key] ?? 0 : 0, to: outDir)
        print(summary(of: cut))
    }
}

private func write(_ cut: Cut, scale256: Float, glow: Float, to outDir: String) throws {
    let cx = (cut.box.x0 + cut.box.x1) / 2, cy = (cut.box.y0 + cut.box.y1) / 2
    for out in outputSizes {
        let place = Placement(size: out.size, scale: scale256 * Float(out.size) / 256, centreX: cx, centreY: cy)
        let emblem = sharpened(renderEmblem(cut, place, supersample: out.supersample), amount: out.sharpen, sigma: sharpenSigma)
        let layer = withGlow(emblem, GlowStyle(strength: glow, radius: glowRadius))
        try savePNG(image(from: layer), to: "\(outDir)/\(cut.key)\(out.suffix).png")
    }
}

private func summary(of cut: Cut) -> String {
    let r = cut.report
    let name = cut.key.padding(toLength: 12, withPad: " ", startingAt: 0)
    return name + String(format: "%3.0f x %3.0f px  vision %5d  final %5d  edge-aware material only %5d  plate or holes filled %5d  fallback share %4.1f%%  edge px snapped %4d, kept (flat) %4d",
                         cut.box.x1 - cut.box.x0, cut.box.y1 - cut.box.y0, r.visionPixels, r.finalPixels,
                         r.materialOnly, r.plateOnly, r.fallbackShare * 100, r.snappedEdge, r.lowContrastEdge)
}

// MARK: - entry

do {
    try runBuild(arguments: Array(CommandLine.arguments.dropFirst()))
} catch {
    FileHandle.standardError.write(Data("build-rank-badges: \(error)\n".utf8))
    exit(1)
}
