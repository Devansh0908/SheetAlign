using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Printing;
using System.IO;
using System.IO.Compression;
using System.IO.Pipes;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace SheetAlign
{
    internal static class Program
    {
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern bool SetDllDirectory(string lpPathName);

        [DllImport("dwmapi.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int attrValue, int attrSize);

        private const int DWMWA_USE_IMMERSIVE_DARK_MODE = 20;
        private const int DWMWA_USE_IMMERSIVE_DARK_MODE_BEFORE_20H1 = 19;

        private static string _runtimeDir;
        private static string _appDir;
        private static Mutex _singleMutex;
        private static MainWindow _mainWindow;

        internal static readonly string PipeName =
            "SheetAlign_IPC_" + Environment.UserName.Replace("\\", "_").Replace(" ", "_");

        internal static readonly string SpoolDir = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "SheetAlign",
            "Spool"
        );

        internal static readonly string IncomingJobsDir = Path.Combine(SpoolDir, "Jobs");

        [STAThread]
        private static void Main(string[] args)
        {
            AppDomain.CurrentDomain.AssemblyResolve += OnAssemblyResolve;

            if (args != null && args.Length > 0 && args[0] == "--check")
            {
                Environment.ExitCode = RunSmokeCheck();
                return;
            }

            if (args != null && args.Length > 0 && args[0] == "--watch-spool")
            {
                RunSpoolWatcherDaemon();
                return;
            }

            // Collect any file paths passed via CLI / Open With / Drag onto shortcut
            var startupFiles = new List<string>();
            if (args != null)
            {
                foreach (string a in args)
                {
                    if (!string.IsNullOrWhiteSpace(a) && !a.StartsWith("--") && File.Exists(a))
                        startupFiles.Add(Path.GetFullPath(a));
                }
            }

            // Single-instance check: forward files to already-open window if running
            bool createdNew = false;
            _singleMutex = new Mutex(true, "Local\\" + PipeName, out createdNew);
            if (!createdNew)
            {
                SendFilesToRunningInstance(startupFiles);
                return;
            }

            try
            {
                PrepareRuntimeFiles();
                Directory.CreateDirectory(SpoolDir);
                Directory.CreateDirectory(IncomingJobsDir);
            }
            catch (Exception ex)
            {
                MessageBox.Show(
                    "Failed to prepare SheetAlign runtime files:\n" + ex.Message,
                    "SheetAlign",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error
                );
                return;
            }

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            RunDesktopApp(startupFiles);

            if (_singleMutex != null)
            {
                try { _singleMutex.ReleaseMutex(); } catch { }
                _singleMutex.Dispose();
            }
        }

        private static Assembly OnAssemblyResolve(object sender, ResolveEventArgs e)
        {
            try
            {
                string simpleName = new AssemblyName(e.Name).Name;
                string resourceName = simpleName + ".dll";
                Assembly self = Assembly.GetExecutingAssembly();
                using (Stream s = self.GetManifestResourceStream(resourceName))
                {
                    if (s == null) return null;
                    byte[] data = new byte[s.Length];
                    int read = 0;
                    while (read < data.Length)
                    {
                        int n = s.Read(data, read, data.Length - read);
                        if (n <= 0) break;
                        read += n;
                    }
                    return Assembly.Load(data);
                }
            }
            catch
            {
                return null;
            }
        }

        private static int RunSmokeCheck()
        {
            try
            {
                Assembly self = Assembly.GetExecutingAssembly();
                string[] required =
                {
                    "dist.zip",
                    "logo.ico",
                    "WebView2Loader.dll",
                    "Microsoft.Web.WebView2.Core.dll",
                    "Microsoft.Web.WebView2.WinForms.dll"
                };
                foreach (string r in required)
                {
                    if (self.GetManifestResourceStream(r) == null)
                        return 2;
                }
                PrepareRuntimeFiles();
                if (!File.Exists(Path.Combine(_appDir, "index.html"))) return 3;
                if (!File.Exists(Path.Combine(_runtimeDir, "WebView2Loader.dll"))) return 4;
                string ver = CheckWebView2Version();
                if (string.IsNullOrEmpty(ver)) return 5;
                // Verify printer enumeration API works without error
                int _ = PrinterSettings.InstalledPrinters.Count;
                return _ >= 0 ? 0 : 6;
            }
            catch
            {
                return 1;
            }
        }

        /// <summary>
        /// Prunes stale runtime/&lt;hash&gt; directories and old Spool/Jobs PDFs (&gt;7 days or &gt;50 newest).
        /// </summary>
        internal static void CleanupOldArtifacts(string activeStamp)
        {
            try
            {
                string runtimeRoot = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "SheetAlign",
                    "runtime"
                );
                if (Directory.Exists(runtimeRoot))
                {
                    foreach (string dir in Directory.GetDirectories(runtimeRoot))
                    {
                        string name = Path.GetFileName(dir);
                        if (!string.Equals(name, activeStamp, StringComparison.OrdinalIgnoreCase))
                        {
                            try { Directory.Delete(dir, true); } catch { }
                        }
                    }
                }
            }
            catch { }

            try
            {
                if (Directory.Exists(IncomingJobsDir))
                {
                    var files = new DirectoryInfo(IncomingJobsDir).GetFiles("*.pdf");
                    Array.Sort(files, (a, b) => b.LastWriteTimeUtc.CompareTo(a.LastWriteTimeUtc));
                    DateTime cutoff = DateTime.UtcNow.AddDays(-7);
                    for (int i = 0; i < files.Length; i++)
                    {
                        if (i >= 50 || files[i].LastWriteTimeUtc < cutoff)
                        {
                            try { files[i].Delete(); } catch { }
                        }
                    }
                }
            }
            catch { }
        }

        /// <summary>
        /// Generates a minimal valid PDF test label into the spool folder to verify capture end-to-end.
        /// </summary>
        internal static string WriteSyntheticTestJobPdf()
        {
            Directory.CreateDirectory(SpoolDir);
            string pdfPath = Path.Combine(SpoolDir, "incoming.pdf");
            string content =
                "BT /F1 18 Tf 40 220 Td (SheetAlign Test Job) Tj " +
                "0 -26 Td /F1 11 Tf (Virtual Printer Spool Pipeline OK) Tj " +
                "0 -20 Td (Exact 100% Scale Ready) Tj ET\n";
            int len = Encoding.ASCII.GetByteCount(content);
            var sb = new StringBuilder();
            sb.Append("%PDF-1.4\n");
            var offsets = new List<int>();
            Action<string> obj = (body) =>
            {
                offsets.Add(Encoding.ASCII.GetByteCount(sb.ToString()));
                sb.Append(offsets.Count).Append(" 0 obj\n").Append(body).Append("\nendobj\n");
            };
            obj("<< /Type /Catalog /Pages 2 0 R >>");
            obj("<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
            obj("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 288 288] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>");
            obj("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
            obj("<< /Length " + len + " >>\nstream\n" + content + "endstream");

            int xrefPos = Encoding.ASCII.GetByteCount(sb.ToString());
            sb.Append("xref\n0 ").Append(offsets.Count + 1).Append("\n");
            sb.Append("0000000000 65535 f \n");
            foreach (int off in offsets)
                sb.Append(off.ToString("0000000000")).Append(" 00000 n \n");
            sb.Append("trailer\n<< /Size ").Append(offsets.Count + 1).Append(" /Root 1 0 R >>\n");
            sb.Append("startxref\n").Append(xrefPos).Append("\n%%EOF\n");

            File.WriteAllBytes(pdfPath, Encoding.ASCII.GetBytes(sb.ToString()));
            return pdfPath;
        }

        internal static bool IsSpoolWatcherRunning()
        {
            try
            {
                Mutex existing;
                if (Mutex.TryOpenExisting("Local\\" + PipeName + "_SpoolWatcher", out existing))
                {
                    existing.Dispose();
                    return true;
                }
            }
            catch { }
            return false;
        }

        [MethodImpl(MethodImplOptions.NoInlining)]
        private static string CheckWebView2Version()
        {
            return CoreWebView2Environment.GetAvailableBrowserVersionString();
        }

        private static void SendFilesToRunningInstance(List<string> files)
        {
            try
            {
                using (var client = new NamedPipeClientStream(".", PipeName, PipeDirection.Out))
                {
                    client.Connect(2000);
                    var payload = new JavaScriptSerializer().Serialize(files);
                    byte[] bytes = Encoding.UTF8.GetBytes(payload);
                    client.Write(bytes, 0, bytes.Length);
                    client.Flush();
                }
            }
            catch
            {
                // Best effort; ignore if existing instance is closing
            }
        }

        private static void StartIpcServer()
        {
            var thread = new Thread(() =>
            {
                while (true)
                {
                    try
                    {
                        using (var server = new NamedPipeServerStream(PipeName, PipeDirection.In, 4))
                        {
                            server.WaitForConnection();
                            using (var ms = new MemoryStream())
                            {
                                byte[] buf = new byte[4096];
                                int n;
                                while ((n = server.Read(buf, 0, buf.Length)) > 0)
                                    ms.Write(buf, 0, n);

                                string json = Encoding.UTF8.GetString(ms.ToArray());
                                var files = new JavaScriptSerializer().Deserialize<List<string>>(json) ?? new List<string>();
                                var win = _mainWindow;
                                if (win != null && !win.IsDisposed)
                                {
                                    win.BeginInvoke(new Action(() =>
                                    {
                                        win.BringToFrontAndRestore();
                                        foreach (string f in files)
                                        {
                                            if (File.Exists(f))
                                                win.EnqueueFileToOpen(f);
                                        }
                                    }));
                                }
                            }
                        }
                    }
                    catch
                    {
                        Thread.Sleep(250);
                    }
                }
            })
            {
                IsBackground = true
            };
            thread.Start();
        }

        /// <summary>
        /// Background daemon watching %LOCALAPPDATA%\SheetAlign\Spool\incoming.pdf.
        /// Any app that prints to the "SheetAlign" virtual printer lands directly here.
        /// </summary>
        private static void RunSpoolWatcherDaemon()
        {
            bool created = false;
            using (var m = new Mutex(true, "Local\\" + PipeName + "_SpoolWatcher", out created))
            {
                if (!created) return;

                Directory.CreateDirectory(SpoolDir);
                Directory.CreateDirectory(IncomingJobsDir);

                string incomingPdf = Path.Combine(SpoolDir, "incoming.pdf");
                string selfExe = Application.ExecutablePath;

                while (true)
                {
                    try
                    {
                        if (File.Exists(incomingPdf))
                        {
                            string jobFile = TryClaimSpoolFile(incomingPdf);
                            if (jobFile != null)
                            {
                                Process.Start(new ProcessStartInfo
                                {
                                    FileName = selfExe,
                                    Arguments = "\"" + jobFile + "\"",
                                    UseShellExecute = false,
                                });
                            }
                        }
                    }
                    catch { }
                    Thread.Sleep(450);
                }
            }
        }

        internal static string TryClaimSpoolFile(string incomingPdf)
        {
            try
            {
                var fi = new FileInfo(incomingPdf);
                if (!fi.Exists || fi.Length < 100) return null;

                long prevLen = fi.Length;
                Thread.Sleep(350);
                fi.Refresh();
                if (!fi.Exists || fi.Length != prevLen) return null;

                // Ensure spooler released exclusive write lock
                using (var fs = File.Open(incomingPdf, FileMode.Open, FileAccess.ReadWrite, FileShare.None))
                {
                    if (fs.Length < 100) return null;
                }

                Directory.CreateDirectory(IncomingJobsDir);
                string jobPath = Path.Combine(
                    IncomingJobsDir,
                    "PrintJob_" + DateTime.Now.ToString("yyyyMMdd_HHmmss_fff") + ".pdf"
                );
                File.Move(incomingPdf, jobPath);
                return jobPath;
            }
            catch
            {
                return null;
            }
        }

        private static string ComputeResourceHash(Stream s)
        {
            using (var sha = SHA256.Create())
            {
                byte[] hash = sha.ComputeHash(s);
                var sb = new StringBuilder(12);
                for (int i = 0; i < 6; i++)
                    sb.Append(hash[i].ToString("x2"));
                return sb.ToString();
            }
        }

        private static void PrepareRuntimeFiles()
        {
            Assembly self = Assembly.GetExecutingAssembly();
            string stamp;
            using (Stream zs = self.GetManifestResourceStream("dist.zip"))
            {
                if (zs == null)
                    throw new InvalidOperationException("Embedded dist.zip missing.");
                stamp = ComputeResourceHash(zs);
            }

            string baseDir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "SheetAlign",
                "runtime",
                stamp
            );
            _runtimeDir = baseDir;
            _appDir = Path.Combine(baseDir, "app");

            Directory.CreateDirectory(_runtimeDir);
            CleanupOldArtifacts(stamp);

            string loaderPath = Path.Combine(_runtimeDir, "WebView2Loader.dll");
            if (!File.Exists(loaderPath))
            {
                using (Stream ls = self.GetManifestResourceStream("WebView2Loader.dll"))
                {
                    if (ls == null)
                        throw new InvalidOperationException("Embedded WebView2Loader.dll missing.");
                    using (var fs = File.Create(loaderPath))
                        ls.CopyTo(fs);
                }
            }
            SetDllDirectory(_runtimeDir);

            string marker = Path.Combine(_appDir, ".ready");
            if (!File.Exists(marker) || !File.Exists(Path.Combine(_appDir, "index.html")))
            {
                if (Directory.Exists(_appDir))
                {
                    try { Directory.Delete(_appDir, true); } catch { }
                }
                Directory.CreateDirectory(_appDir);

                using (Stream zs = self.GetManifestResourceStream("dist.zip"))
                using (var archive = new ZipArchive(zs, ZipArchiveMode.Read))
                {
                    foreach (ZipArchiveEntry entry in archive.Entries)
                    {
                        if (string.IsNullOrEmpty(entry.Name)) continue;
                        string destPath = Path.Combine(_appDir, entry.FullName.Replace('/', Path.DirectorySeparatorChar));
                        string destDir = Path.GetDirectoryName(destPath);
                        if (!string.IsNullOrEmpty(destDir))
                            Directory.CreateDirectory(destDir);
                        using (Stream es = entry.Open())
                        using (var fs = File.Create(destPath))
                            es.CopyTo(fs);
                    }
                }
                File.WriteAllText(marker, stamp);
            }
        }

        [MethodImpl(MethodImplOptions.NoInlining)]
        private static void RunDesktopApp(List<string> startupFiles)
        {
            string wvVersion = null;
            try
            {
                wvVersion = CoreWebView2Environment.GetAvailableBrowserVersionString();
            }
            catch { }

            if (string.IsNullOrEmpty(wvVersion))
            {
                MessageBox.Show(
                    "Microsoft Edge WebView2 Runtime is required to run SheetAlign.\nPlease install WebView2 Runtime from Microsoft and relaunch.",
                    "SheetAlign",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Warning
                );
                return;
            }

            StartIpcServer();
            _mainWindow = new MainWindow(_appDir, startupFiles);
            Application.Run(_mainWindow);
        }

        internal static void EnableDarkTitleBar(IntPtr handle)
        {
            try
            {
                int useDark = 1;
                int hr = DwmSetWindowAttribute(handle, DWMWA_USE_IMMERSIVE_DARK_MODE, ref useDark, sizeof(int));
                if (hr != 0)
                {
                    DwmSetWindowAttribute(handle, DWMWA_USE_IMMERSIVE_DARK_MODE_BEFORE_20H1, ref useDark, sizeof(int));
                }
            }
            catch { }
        }
    }

    internal sealed class MainWindow : Form
    {
        private readonly string _appDir;
        private readonly WebView2 _webView;
        private readonly List<string> _pendingFiles = new List<string>();
        private readonly JavaScriptSerializer _json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
        private bool _jsReady = false;
        private System.Windows.Forms.Timer _spoolPollTimer;

        public MainWindow(string appDir, List<string> startupFiles)
        {
            _appDir = appDir;
            if (startupFiles != null) _pendingFiles.AddRange(startupFiles);

            Text = "SheetAlign — Print Layout Studio";
            StartPosition = FormStartPosition.CenterScreen;
            Size = new Size(1380, 860);
            MinimumSize = new Size(920, 600);
            BackColor = Color.FromArgb(16, 16, 18);

            try
            {
                using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream("logo.ico"))
                {
                    if (s != null) Icon = new Icon(s);
                }
            }
            catch { }

            _webView = new WebView2
            {
                Dock = DockStyle.Fill,
                DefaultBackgroundColor = Color.FromArgb(255, 16, 16, 18)
            };
            Controls.Add(_webView);

            HandleCreated += (s, e) => Program.EnableDarkTitleBar(Handle);
            Load += async (s, e) => await InitializeWebViewAsync();

            // Watch spool folder directly even if the background daemon isn't running
            _spoolPollTimer = new System.Windows.Forms.Timer { Interval = 700 };
            _spoolPollTimer.Tick += (s, e) => CheckSpoolFolder();
            _spoolPollTimer.Start();
        }

        private void CheckSpoolFolder()
        {
            try
            {
                string incomingPdf = Path.Combine(Program.SpoolDir, "incoming.pdf");
                if (File.Exists(incomingPdf))
                {
                    string claimed = Program.TryClaimSpoolFile(incomingPdf);
                    if (claimed != null)
                    {
                        BringToFrontAndRestore();
                        EnqueueFileToOpen(claimed);
                    }
                }
            }
            catch { }
        }

        public void BringToFrontAndRestore()
        {
            if (WindowState == FormWindowState.Minimized)
                WindowState = FormWindowState.Normal;
            Activate();
            BringToFront();
        }

        public void EnqueueFileToOpen(string filePath)
        {
            if (!File.Exists(filePath)) return;
            _pendingFiles.Add(filePath);
            if (_jsReady) FlushPendingFiles();
        }

        private void FlushPendingFiles()
        {
            if (!_jsReady || _webView.CoreWebView2 == null) return;
            if (_pendingFiles.Count == 0) return;

            var copy = _pendingFiles.ToArray();
            _pendingFiles.Clear();

            foreach (string path in copy)
            {
                try
                {
                    byte[] bytes = File.ReadAllBytes(path);
                    string b64 = Convert.ToBase64String(bytes);
                    string ext = Path.GetExtension(path).ToLowerInvariant();
                    string mime = "application/octet-stream";
                    if (ext == ".pdf") mime = "application/pdf";
                    else if (ext == ".png") mime = "image/png";
                    else if (ext == ".jpg" || ext == ".jpeg") mime = "image/jpeg";
                    else if (ext == ".webp") mime = "image/webp";

                    var msg = new
                    {
                        type = "openFile",
                        name = Path.GetFileName(path),
                        mime = mime,
                        base64 = b64
                    };
                    _webView.CoreWebView2.PostWebMessageAsJson(_json.Serialize(msg));
                }
                catch { }
            }
        }

        private void SendPrintersList()
        {
            if (_webView.CoreWebView2 == null) return;
            try
            {
                var list = new List<string>();
                foreach (string p in PrinterSettings.InstalledPrinters)
                {
                    // Skip the SheetAlign virtual printer inside its own output picker to avoid loops
                    if (!string.Equals(p, "SheetAlign", StringComparison.OrdinalIgnoreCase))
                        list.Add(p);
                }
                string defaultPrinter = "";
                try
                {
                    var def = new PrinterSettings().PrinterName;
                    if (!string.Equals(def, "SheetAlign", StringComparison.OrdinalIgnoreCase))
                        defaultPrinter = def;
                    else if (list.Count > 0)
                        defaultPrinter = list[0];
                }
                catch { }

                bool hasVirtualPrinter = false;
                foreach (string p in PrinterSettings.InstalledPrinters)
                {
                    if (string.Equals(p, "SheetAlign", StringComparison.OrdinalIgnoreCase))
                    {
                        hasVirtualPrinter = true;
                        break;
                    }
                }

                int spoolJobCount = 0;
                try
                {
                    if (Directory.Exists(Program.IncomingJobsDir))
                        spoolJobCount = Directory.GetFiles(Program.IncomingJobsDir, "*.pdf").Length;
                }
                catch { }

                var msg = new
                {
                    type = "printers",
                    printers = list,
                    defaultPrinter = defaultPrinter,
                    hasVirtualPrinter = hasVirtualPrinter,
                    virtualPrinterStatus = new
                    {
                        installed = hasVirtualPrinter,
                        watcherRunning = Program.IsSpoolWatcherRunning(),
                        spoolJobCount = spoolJobCount,
                        spoolDir = Program.SpoolDir
                    }
                };
                _webView.CoreWebView2.PostWebMessageAsJson(_json.Serialize(msg));
            }
            catch (Exception ex)
            {
                var err = new { type = "printers", printers = new string[0], defaultPrinter = "", error = ex.Message };
                _webView.CoreWebView2.PostWebMessageAsJson(_json.Serialize(err));
            }
        }

        private async Task HandleNativePrintAsync(Dictionary<string, object> req)
        {
            try
            {
                CoreWebView2 core = _webView.CoreWebView2;
                CoreWebView2PrintSettings s = core.Environment.CreatePrintSettings();

                if (req.ContainsKey("printerName") && req["printerName"] != null)
                {
                    string pn = Convert.ToString(req["printerName"]);
                    if (!string.IsNullOrEmpty(pn)) s.PrinterName = pn;
                }

                // Lock 100% scale, exact 0 mm margins, no browser headers/footers!
                double scalePct = req.ContainsKey("scalePct") ? Convert.ToDouble(req["scalePct"]) : 100.0;
                s.ScaleFactor = Math.Max(0.1, Math.Min(2.0, scalePct / 100.0));
                s.MarginTop = 0.0;
                s.MarginBottom = 0.0;
                s.MarginLeft = 0.0;
                s.MarginRight = 0.0;
                s.ShouldPrintHeaderAndFooter = false;
                s.ShouldPrintBackgrounds = false;

                // Exact physical paper size (mm -> inches)
                if (req.ContainsKey("widthMm") && req.ContainsKey("heightMm"))
                {
                    double wMm = Convert.ToDouble(req["widthMm"]);
                    double hMm = Convert.ToDouble(req["heightMm"]);
                    if (wMm > 10 && hMm > 10)
                    {
                        s.PageWidth = wMm / 25.4;
                        s.PageHeight = hMm / 25.4;
                    }
                }

                bool landscape = req.ContainsKey("orientation") &&
                    string.Equals(Convert.ToString(req["orientation"]), "landscape", StringComparison.OrdinalIgnoreCase);
                s.Orientation = landscape ? CoreWebView2PrintOrientation.Landscape : CoreWebView2PrintOrientation.Portrait;

                int copies = req.ContainsKey("copies") ? Convert.ToInt32(req["copies"]) : 1;
                s.Copies = Math.Max(1, Math.Min(999, copies));

                bool grayscale = req.ContainsKey("grayscale") && Convert.ToBoolean(req["grayscale"]);
                s.ColorMode = grayscale ? CoreWebView2PrintColorMode.Grayscale : CoreWebView2PrintColorMode.Color;

                if (req.ContainsKey("pageRanges") && req["pageRanges"] != null)
                {
                    string pr = Convert.ToString(req["pageRanges"]).Trim();
                    if (!string.IsNullOrEmpty(pr)) s.PageRanges = pr;
                }

                CoreWebView2PrintStatus status = await core.PrintAsync(s);
                bool ok = status == CoreWebView2PrintStatus.Succeeded;
                var reply = new
                {
                    type = "printResult",
                    ok = ok,
                    status = status.ToString(),
                    message = ok
                        ? "Sent directly to printer at locked " + Math.Round(scalePct) + "% scale."
                        : "Print status: " + status.ToString()
                };
                core.PostWebMessageAsJson(_json.Serialize(reply));
            }
            catch (Exception ex)
            {
                var reply = new { type = "printResult", ok = false, status = "Error", message = ex.Message };
                _webView.CoreWebView2.PostWebMessageAsJson(_json.Serialize(reply));
            }
        }

        private async Task InitializeWebViewAsync()
        {
            try
            {
                string userDataDir = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "SheetAlign",
                    "WebViewData"
                );
                Directory.CreateDirectory(userDataDir);

                CoreWebView2Environment env = await CoreWebView2Environment.CreateAsync(
                    null,
                    userDataDir,
                    new CoreWebView2EnvironmentOptions()
                );

                await _webView.EnsureCoreWebView2Async(env);
                CoreWebView2 core = _webView.CoreWebView2;

                core.SetVirtualHostNameToFolderMapping(
                    "sheetalign.app",
                    _appDir,
                    CoreWebView2HostResourceAccessKind.Allow
                );

                core.Settings.AreDefaultContextMenusEnabled = false;
                core.Settings.IsStatusBarEnabled = false;
                core.Settings.IsZoomControlEnabled = false;
                core.Settings.AreDevToolsEnabled = false;
                core.Settings.AreBrowserAcceleratorKeysEnabled = true;

                core.WebMessageReceived += async (sender, args) =>
                {
                    try
                    {
                        var dict = _json.Deserialize<Dictionary<string, object>>(args.WebMessageAsJson);
                        if (dict == null || !dict.ContainsKey("type")) return;
                        string type = Convert.ToString(dict["type"]);

                        if (type == "ready")
                        {
                            _jsReady = true;
                            SendPrintersList();
                            FlushPendingFiles();
                        }
                        else if (type == "getPrinters")
                        {
                            SendPrintersList();
                        }
                        else if (type == "nativePrint")
                        {
                            await HandleNativePrintAsync(dict);
                        }
                        else if (type == "systemPrint")
                        {
                            core.ShowPrintUI(CoreWebView2PrintDialogKind.System);
                        }
                        else if (type == "sendTestJob")
                        {
                            try
                            {
                                Program.WriteSyntheticTestJobPdf();
                                core.PostWebMessageAsJson(_json.Serialize(new
                                {
                                    type = "testJobResult",
                                    ok = true,
                                    message = "Test PDF dropped into spool folder — capturing now..."
                                }));
                            }
                            catch (Exception ex)
                            {
                                core.PostWebMessageAsJson(_json.Serialize(new
                                {
                                    type = "testJobResult",
                                    ok = false,
                                    message = ex.Message
                                }));
                            }
                        }
                    }
                    catch { }
                };

                core.NewWindowRequested += (sender, args) =>
                {
                    args.Handled = true;
                    try
                    {
                        if ((args.Uri.StartsWith("http://", StringComparison.OrdinalIgnoreCase) ||
                             args.Uri.StartsWith("https://", StringComparison.OrdinalIgnoreCase)) &&
                            !args.Uri.StartsWith("https://sheetalign.app", StringComparison.OrdinalIgnoreCase))
                        {
                            Process.Start(new ProcessStartInfo(args.Uri) { UseShellExecute = true });
                        }
                    }
                    catch { }
                };

                _webView.Source = new Uri("https://sheetalign.app/index.html");
            }
            catch (Exception ex)
            {
                MessageBox.Show(
                    "Could not initialize SheetAlign window:\n" + ex.Message,
                    "SheetAlign",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error
                );
                Close();
            }
        }

        protected override void OnFormClosed(FormClosedEventArgs e)
        {
            if (_spoolPollTimer != null)
            {
                _spoolPollTimer.Stop();
                _spoolPollTimer.Dispose();
            }
            base.OnFormClosed(e);
        }
    }
}
