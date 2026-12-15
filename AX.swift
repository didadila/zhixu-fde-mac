import Foundation
import AppKit
import ApplicationServices

let bundle = "com.tencent.xinWeChat"
func say(_ s: String) { print(s); fflush(stdout) }
func stop(_ s: String) -> Never { say(s); exit(2) }

func attr(_ e: AXUIElement, _ k: String) -> CFTypeRef? {
    var result: CFTypeRef?
    guard AXUIElementCopyAttributeValue(e, k as CFString, &result) == .success else { return nil }
    return result
}
func children(_ e: AXUIElement) -> [AXUIElement] {
    (attr(e, "AXChildren") as? [AXUIElement]) ?? []
}
func ident(_ e: AXUIElement) -> String { attr(e,"AXIdentifier") as? String ?? "" }
func label(_ e: AXUIElement) -> String? {
    for k in ["AXTitle","AXValue","AXDescription"] {
        if let s = attr(e,k) as? String, !s.isEmpty { return s }
    }
    return nil
}
func rect(_ e: AXUIElement) -> CGRect? {
    guard let a = attr(e,"AXPosition"), let b = attr(e,"AXSize"),
        CFGetTypeID(a) == AXValueGetTypeID(), CFGetTypeID(b) == AXValueGetTypeID() else { return nil }
    var p = CGPoint.zero, s = CGSize.zero
    guard AXValueGetValue(a as! AXValue,.cgPoint,&p), AXValueGetValue(b as! AXValue,.cgSize,&s),
          s.width > 0, s.height > 0 else { return nil }
    return CGRect(origin:p,size:s)
}
func mainWindow(_ a: AXUIElement) -> AXUIElement? {
    guard let w = attr(a,"AXMainWindow"), CFGetTypeID(w) == AXUIElementGetTypeID() else { return nil }
    return (w as! AXUIElement)
}
func find(_ w: AXUIElement) -> (AXUIElement,AXUIElement)? {
    var q = [w], idx = 0, names = [AXUIElement](), lists = [AXUIElement]()
    while idx < q.count {
        guard q.count <= 1800 else { return nil }
        let e = q[idx]; idx += 1
        let id = ident(e)
        if id == "current_chat_name_label" { names.append(e); continue }
        if id == "chat_message_list" { lists.append(e); continue }
        if id == "chat_log_message_list" || id == "cancel_btn" { return nil }
        if id.hasPrefix("session_item_") || id == "chat_bubble_item_view" { continue }
        q.append(contentsOf:children(e))
    }
    guard names.count == 1 && lists.count == 1 else { return nil }
    return (names[0], lists[0])
}
func front(_ pid: pid_t) -> Bool {
    NSWorkspace.shared.frontmostApplication?.processIdentifier == pid
}
func snapshot(_ app: AXUIElement, _ pid: pid_t, _ title: String) -> [String]? {
    guard front(pid), let w = mainWindow(app), let (name,list) = find(w),
          label(name) == title, let clip = rect(list) else { return nil }
    var rows = [(CGFloat,String)]()
    for node in children(list) where ident(node) == "chat_bubble_item_view" {
        guard let box = rect(node) else { return nil }
        if !clip.intersects(box) { continue }
        guard let t = label(node) else { return nil }
        rows.append((box.minY,t))
    }
    guard front(pid), let w2 = mainWindow(app), CFEqual(w,w2),
          let (n2,l2) = find(w2), CFEqual(list,l2), label(n2) == title, front(pid) else { return nil }
    rows.sort { $0.0 < $1.0 }
    guard !rows.isEmpty, zip(rows,rows.dropFirst()).allSatisfy({ $0.0 < $1.0 }) else { return nil }
    return rows.map { $0.1 }
}

// Only a unique two-or-more row overlap can extend the previous observation.
func extra(_ old: [String], _ new: [String]) -> Int? {
    if old == new { return 0 }
    let limit = min(old.count,new.count)
    guard limit >= 2 else { return nil }
    let hits = (2...limit).filter { old.suffix($0).elementsEqual(new.prefix($0)) }
    guard hits.count == 1, let k = hits.first, Set(new.prefix(k)).count > 1 else { return nil }
    for seq in [old,new] {
        if (0...(seq.count-k)).filter({ seq[$0..<($0+k)].elementsEqual(new.prefix(k)) }).count != 1 { return nil }
    }
    return new.count-k
}
let args = Array(CommandLine.arguments.dropFirst())
if args == ["--selftest"] {
    let a = ["a","b","c"]
    precondition(extra(a,a) == 0)
    precondition(extra(a,["b","c","d","d"]) == 2)
    precondition(extra(a,["x","y"]) == nil)
    precondition(extra(a,["c","d"]) == nil)
    precondition(extra(["a","a"],["a","a","a"]) == nil)
    precondition(extra(a,["b","c","b","c"]) == nil)
    say("6 alignment checks passed"); exit(0)
}
let apps = NSRunningApplication.runningApplications(withBundleIdentifier:bundle)
let located = NSWorkspace.shared.urlForApplication(withBundleIdentifier:bundle) != nil
say("WeChat registered=\(located), running=\(apps.count)")
if args.isEmpty { exit(0) }
guard args == ["--test"] else { stop("Use --test or --selftest") }
guard apps.count == 1 else { stop("需要恰好一个运行中的个人微信。") }
guard AXIsProcessTrusted() else { stop("当前进程没有辅助功能权限，停止。未修改任何权限。") }
say("仅用于已获同意的模拟对话。请输入唯一的测试会话标题，回车后切回该会话，保持在底部。最长 90 秒。")
guard let title = readLine(), !title.isEmpty else { stop("取消") }
let pid = apps[0].processIdentifier
let app = AXUIElementCreateApplication(pid)
AXUIElementSetMessagingTimeout(app,0.4)
let until = ProcessInfo.processInfo.systemUptime + 90
var previous: [String]? = nil, stable: [String]? = nil
var started = false, total = 0
while ProcessInfo.processInfo.systemUptime < until {
    defer { Thread.sleep(forTimeInterval:0.45) }
    if !front(pid) {
        if started { say("微信离开前台，停止。"); break }
        continue
    }
    started = true
    guard let now = snapshot(app,pid,title) else { stop("未通过窗口、标题、气泡或可读性检查，停止。") }
    if previous != now { previous = now; continue }
    if stable == now { continue }
    guard let add = stable.map({extra($0,now)}) ?? now.count else { stop("窗口重叠不充分或重复，停止，需核对。") }
    let kind = stable == nil ? "baseline" : "candidate"
    if add > 0 {
        let payload: [String:Any] = ["kind":kind,"sender":"UNKNOWN","observed_at":Date().timeIntervalSince1970,"labels":Array(now.suffix(add))]
        guard let data = try? JSONSerialization.data(withJSONObject:payload) else { stop("编码失败") }
        say("AXDATA " + data.base64EncodedString())
    }
    if stable != nil { total += add }
    say("\(kind) rows=\(add) candidate_total=\(total)")
    stable = now
}
if stable == nil { stop("没有取得稳定的基线。") }
say("结束。仅统计可见标签，无法确认发件人、消息时间及连续性。")
