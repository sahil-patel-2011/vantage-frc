// A single *native window*, including its real macOS title bar. No display,
// microphone, system audio, other windows, or the user's own mouse is recorded.
import AVFoundation
import AppKit
import Foundation
import ScreenCaptureKit

final class RecordingDelegate: NSObject, SCRecordingOutputDelegate, @unchecked Sendable {
    let finished = DispatchSemaphore(value: 0)
    func waitForFile() -> Bool { finished.wait(timeout: .now() + 15) == .success }
    func recordingOutputDidStartRecording(_ output: SCRecordingOutput) {
        FileHandle.standardOutput.write(Data("READY\n".utf8))
    }
    func recordingOutputDidFinishRecording(_ output: SCRecordingOutput) { finished.signal() }
    func recordingOutput(_ output: SCRecordingOutput, didFailWithError error: any Error) {
        FileHandle.standardError.write(Data("\(error)\n".utf8))
        exit(1)
    }
}

@main struct CaptureWindow {
    @MainActor static func main() async throws {
        // ScreenCaptureKit needs a WindowServer connection even in a CLI tool.
        // No app icon, menu, or capture window is created by the recorder.
        let application = NSApplication.shared
        application.setActivationPolicy(.prohibited)
        application.finishLaunching()
        let args = CommandLine.arguments
        guard args.count == 4, let id = UInt32(args[1]), let pid = Int32(args[2]) else {
            throw NSError(domain: "Expected window ID, owner PID and a new MP4 path", code: 1)
        }
        let url = URL(fileURLWithPath: args[3])
        guard !FileManager.default.fileExists(atPath: url.path) else {
            throw NSError(domain: "Output already exists", code: 1)
        }
        let sources = try await SCShareableContent.excludingDesktopWindows(true, onScreenWindowsOnly: true)
        guard let window = sources.windows.first(where: { $0.windowID == id && $0.owningApplication?.processID == pid }) else {
            throw NSError(domain: "The requested Vantage window is not on screen", code: 1)
        }
        let filter = SCContentFilter(desktopIndependentWindow: window)
        let config = SCStreamConfiguration()
        config.width = Int(window.frame.width) * 2
        config.height = Int(window.frame.height) * 2
        config.minimumFrameInterval = CMTime(value: 1, timescale: 30)
        config.showsCursor = false
        config.capturesAudio = false
        config.captureMicrophone = false
        config.ignoreShadowsSingleWindow = true
        config.includeChildWindows = false
        let stream = SCStream(filter: filter, configuration: config, delegate: nil)
        let file = SCRecordingOutputConfiguration()
        file.outputURL = url
        file.outputFileType = .mp4
        file.videoCodecType = .h264
        let delegate = RecordingDelegate()
        let output = SCRecordingOutput(configuration: file, delegate: delegate)
        try stream.addRecordingOutput(output)
        try await stream.startCapture()
        _ = await Task.detached { readLine() }.value
        try await stream.stopCapture()
        let completed = await Task.detached { delegate.waitForFile() }.value
        guard completed else { throw NSError(domain: "Window recording did not finalize", code: 1) }
    }
}
