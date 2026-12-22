using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

namespace SheetAlignSetup
{
    internal static class Program
    {
        [DllImport("dwmapi.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int attrValue, int attrSize);

        private static readonly string[] SupportedExts = { ".pdf", ".png", ".jpg", ".jpeg", ".webp" };

        internal static void EnableDarkTitleBar(IntPtr handle)
        {
            try
            {
                int useDark = 1;
                if (DwmSetWindowAttribute(handle, 20, ref useDark, sizeof(int)) != 0)
                    DwmSetWindowAttribute(handle, 19, ref useDark, sizeof(int));
            }
            catch { }
        }

        /// <summary>
        /// Stops any running SheetAlign.exe processes (main app or --watch-spool daemon).
        /// If a previous watcher was launched elevated (Admin), prompts standard UAC once to close it.
        /// </summary>
        internal static void StopRunningSheetAlign()
        {
            int selfId = Process.GetCurrentProcess().Id;
            try
            {
                foreach (Process p in Process.GetProcessesByName("SheetAlign"))
                {
                    if (p.Id == selfId) continue;
                    try
                    {
                        if (p.MainWindowHandle != IntPtr.Zero)
                        {
                            p.CloseMainWindow();
                            p.WaitForExit(1500);
                        }
                        if (!p.HasExited)
                        {
                            p.Kill();
                            p.WaitForExit(3000);
                        }
                    }
                    catch { }
                    finally { p.Dispose(); }
                }
            }
            catch { }

            // If an elevated SheetAlign.exe (from old Admin printer script) is still alive, request UAC once to stop it
            bool anyLeft = false;
            foreach (Process p in Process.GetProcessesByName("SheetAlign"))
            {
                if (p.Id != selfId) anyLeft = true;
                p.Dispose();
            }

            if (anyLeft)
            {
                try
                {
                    var psi = new ProcessStartInfo("taskkill.exe")
                    {
                        Arguments = "/F /IM SheetAlign.exe /T",
                        Verb = "runas",
                        UseShellExecute = true,
                        WindowStyle = ProcessWindowStyle.Hidden,
                    };
                    var kp = Process.Start(psi);
                    if (kp != null) kp.WaitForExit(8000);
                }
                catch { }
            }

            Thread.Sleep(350);
        }

        [STAThread]
        private static void Main(string[] args)
        {
            if (args != null && args.Length > 0 && args[0] == "--check")
            {
                Assembly asm = Assembly.GetExecutingAssembly();
                bool ok =
                    asm.GetManifestResourceStream("SheetAlign.exe") != null &&
                    asm.GetManifestResourceStream("logo.ico") != null &&
                    asm.GetManifestResourceStream("Install-SheetAlign-Printer.ps1") != null &&
                    asm.GetManifestResourceStream("Uninstall-SheetAlign-Printer.ps1") != null;
                Environment.ExitCode = ok ? 0 : 1;
                return;
            }

            if (args != null && args.Length > 0 && args[0] == "--uninstall")
            {
                RunUninstall();
                return;
            }

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new SetupForm());
        }

        internal static string GetInstallDir()
        {
            return Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "Programs",
                "SheetAlign"
            );
        }

        internal static void RegisterOpenWith(string exePath, string icoPath)
        {
            using (var appKey = Registry.CurrentUser.CreateSubKey(@"Software\Classes\Applications\SheetAlign.exe"))
            {
                if (appKey != null)
                {
                    appKey.SetValue("FriendlyAppName", "SheetAlign");
                    using (var iconKey = appKey.CreateSubKey("DefaultIcon"))
                    {
                        if (iconKey != null) iconKey.SetValue("", icoPath + ",0");
                    }
                    using (var cmdKey = appKey.CreateSubKey(@"shell\open\command"))
                    {
                        if (cmdKey != null) cmdKey.SetValue("", "\"" + exePath + "\" \"%1\"");
                    }
                    using (var typesKey = appKey.CreateSubKey("SupportedTypes"))
                    {
                        if (typesKey != null)
                        {
                            foreach (string ext in SupportedExts)
                                typesKey.SetValue(ext, "");
                        }
                    }
                }
            }

            // Register under each extension's OpenWithList so right-click -> Open with -> SheetAlign appears
            foreach (string ext in SupportedExts)
            {
                using (var extKey = Registry.CurrentUser.CreateSubKey(@"Software\Classes\" + ext + @"\OpenWithList\SheetAlign.exe"))
                {
                    // Presence registers it cleanly in Windows Open With menu
                }
            }
        }

        private static void UnregisterOpenWith()
        {
            Registry.CurrentUser.DeleteSubKeyTree(@"Software\Classes\Applications\SheetAlign.exe", false);
            foreach (string ext in SupportedExts)
            {
                Registry.CurrentUser.DeleteSubKeyTree(
                    @"Software\Classes\" + ext + @"\OpenWithList\SheetAlign.exe",
                    false
                );
            }
        }

        private static void RunUninstall()
        {
            DialogResult res = MessageBox.Show(
                "Uninstall SheetAlign (including shortcuts, Open With menu, and virtual printer if installed)?",
                "SheetAlign Uninstall",
                MessageBoxButtons.YesNo,
                MessageBoxIcon.Question
            );
            if (res != DialogResult.Yes) return;

            try
            {
                Program.StopRunningSheetAlign();
                string dir = GetInstallDir();
                string desktopLnk = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),
                    "SheetAlign.lnk"
                );
                string startLnk = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.Programs),
                    "SheetAlign.lnk"
                );
                string startupLnk = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.Startup),
                    "SheetAlign Spool Watcher.lnk"
                );

                if (File.Exists(desktopLnk)) File.Delete(desktopLnk);
                if (File.Exists(startLnk)) File.Delete(startLnk);
                if (File.Exists(startupLnk)) File.Delete(startupLnk);

                UnregisterOpenWith();

                // Remove virtual printer if present
                string uninstPs = Path.Combine(dir, "Uninstall-SheetAlign-Printer.ps1");
                if (File.Exists(uninstPs))
                {
                    try
                    {
                        var psi = new ProcessStartInfo("powershell.exe")
                        {
                            Arguments = "-NoProfile -ExecutionPolicy Bypass -File \"" + uninstPs + "\"",
                            Verb = "runas",
                            UseShellExecute = true,
                        };
                        var p = Process.Start(psi);
                        if (p != null) p.WaitForExit(15000);
                    }
                    catch { }
                }

                Registry.CurrentUser.DeleteSubKeyTree(
                    @"Software\Microsoft\Windows\CurrentVersion\Uninstall\SheetAlign",
                    false
                );

                string cmd = string.Format("/c ping 127.0.0.1 -n 2 > nul & rmdir /s /q \"{0}\"", dir);
                Process.Start(new ProcessStartInfo("cmd.exe", cmd)
                {
                    CreateNoWindow = true,
                    UseShellExecute = false
                });

                MessageBox.Show("SheetAlign has been removed.", "SheetAlign", MessageBoxButtons.OK, MessageBoxIcon.Information);
            }
            catch (Exception ex)
            {
                MessageBox.Show("Uninstall error: " + ex.Message, "SheetAlign", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        }
    }

    internal class SetupForm : Form
    {
        private CheckBox _desktopCb;
        private CheckBox _startMenuCb;
        private CheckBox _openWithCb;
        private CheckBox _virtualPrinterCb;
        private CheckBox _launchCb;
        private Button _installBtn;
        private Label _statusLbl;
        private ProgressBar _progress;

        public SetupForm()
        {
            Text = "Install SheetAlign";
            ClientSize = new Size(460, 366);
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            MinimizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = Color.FromArgb(20, 20, 22);
            ForeColor = Color.FromArgb(243, 243, 244);
            Font = new Font("Segoe UI", 9.5f, FontStyle.Regular);

            try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }
            HandleCreated += (s, e) => Program.EnableDarkTitleBar(Handle);

            var logoBox = new PictureBox
            {
                Location = new Point(28, 24),
                Size = new Size(48, 48),
                SizeMode = PictureBoxSizeMode.Zoom
            };
            using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream("logo.png"))
            {
                if (s != null) logoBox.Image = Image.FromStream(s);
            }
            Controls.Add(logoBox);

            Controls.Add(new Label
            {
                Text = "SheetAlign",
                Location = new Point(88, 24),
                AutoSize = true,
                Font = new Font("Segoe UI", 16f, FontStyle.Bold),
                ForeColor = Color.FromArgb(245, 245, 247)
            });

            Controls.Add(new Label
            {
                Text = "Print Layout Studio · v3.1.3  (Native Desktop App Installer)",
                Location = new Point(89, 55),
                AutoSize = true,
                Font = new Font("Segoe UI", 8.8f),
                ForeColor = Color.FromArgb(148, 148, 156)
            });

            Controls.Add(new Panel
            {
                Location = new Point(28, 90),
                Size = new Size(404, 1),
                BackColor = Color.FromArgb(46, 46, 52)
            });

            Controls.Add(new Label
            {
                Text = "Installs to: %LOCALAPPDATA%\\Programs\\SheetAlign",
                Location = new Point(28, 104),
                AutoSize = true,
                Font = new Font("Segoe UI", 8.5f),
                ForeColor = Color.FromArgb(165, 165, 174)
            });

            _desktopCb = MakeCheck("Create Desktop shortcut", 132, true);
            _startMenuCb = MakeCheck("Add to Start Menu (Windows Search)", 158, true);
            _openWithCb = MakeCheck("Add right-click 'Open with SheetAlign' for PDF & images", 184, true);
            _virtualPrinterCb = MakeCheck("Install 'SheetAlign' virtual printer (Print from any app · Admin)", 210, false);
            _launchCb = MakeCheck("Launch SheetAlign after installation", 236, true);

            Controls.Add(new Label
            {
                Text = "Tip: Virtual printer uses Windows' built-in PDF driver and asks for Admin once.",
                Location = new Point(46, 259),
                AutoSize = true,
                Font = new Font("Segoe UI", 7.8f),
                ForeColor = Color.FromArgb(128, 128, 138)
            });

            _progress = new ProgressBar
            {
                Location = new Point(28, 286),
                Size = new Size(404, 8),
                Minimum = 0,
                Maximum = 100,
                Value = 0,
                Style = ProgressBarStyle.Continuous
            };
            Controls.Add(_progress);

            _statusLbl = new Label
            {
                Text = "Ready to install.",
                Location = new Point(28, 308),
                AutoSize = true,
                Font = new Font("Segoe UI", 8.8f),
                ForeColor = Color.FromArgb(148, 148, 156)
            };
            Controls.Add(_statusLbl);

            _installBtn = new Button
            {
                Text = "Install",
                Location = new Point(328, 310),
                Size = new Size(104, 34),
                FlatStyle = FlatStyle.Flat,
                BackColor = Color.FromArgb(243, 243, 244),
                ForeColor = Color.FromArgb(18, 18, 20),
                Font = new Font("Segoe UI", 9.5f, FontStyle.Bold),
                Cursor = Cursors.Hand
            };
            _installBtn.FlatAppearance.BorderSize = 0;
            _installBtn.Click += OnInstallClick;
            Controls.Add(_installBtn);
        }

        private CheckBox MakeCheck(string text, int y, bool checkedByDefault)
        {
            var cb = new CheckBox
            {
                Text = text,
                Location = new Point(30, y),
                AutoSize = true,
                Checked = checkedByDefault,
                ForeColor = Color.FromArgb(230, 230, 235)
            };
            Controls.Add(cb);
            return cb;
        }

        private void OnInstallClick(object sender, EventArgs e)
        {
            _installBtn.Enabled = false;
            try
            {
                string installDir = Program.GetInstallDir();
                Directory.CreateDirectory(installDir);

                _statusLbl.Text = "Closing running SheetAlign instances...";
                _progress.Value = 15;
                Application.DoEvents();
                Program.StopRunningSheetAlign();

                _statusLbl.Text = "Extracting application files...";
                _progress.Value = 30;
                Application.DoEvents();

                string targetExe = Path.Combine(installDir, "SheetAlign.exe");
                string targetIco = Path.Combine(installDir, "logo.ico");
                string targetUninst = Path.Combine(installDir, "Uninstall.exe");
                string installPrinterPs = Path.Combine(installDir, "Install-SheetAlign-Printer.ps1");
                string uninstallPrinterPs = Path.Combine(installDir, "Uninstall-SheetAlign-Printer.ps1");

                ExtractResource("SheetAlign.exe", targetExe);
                ExtractResource("logo.ico", targetIco);
                ExtractResource("Install-SheetAlign-Printer.ps1", installPrinterPs);
                ExtractResource("Uninstall-SheetAlign-Printer.ps1", uninstallPrinterPs);
                File.Copy(Application.ExecutablePath, targetUninst, true);

                _progress.Value = 55;
                _statusLbl.Text = "Creating shortcuts...";
                Application.DoEvents();

                if (_desktopCb.Checked)
                {
                    string lnk = Path.Combine(
                        Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),
                        "SheetAlign.lnk"
                    );
                    CreateShortcut(lnk, targetExe, targetIco, "SheetAlign — Print Layout Studio");
                }

                if (_startMenuCb.Checked)
                {
                    string lnk = Path.Combine(
                        Environment.GetFolderPath(Environment.SpecialFolder.Programs),
                        "SheetAlign.lnk"
                    );
                    CreateShortcut(lnk, targetExe, targetIco, "SheetAlign — Print Layout Studio");
                }

                if (_openWithCb.Checked)
                {
                    _statusLbl.Text = "Registering Open with SheetAlign...";
                    Application.DoEvents();
                    Program.RegisterOpenWith(targetExe, targetIco);
                }

                _progress.Value = 75;
                _statusLbl.Text = "Registering installed app...";
                Application.DoEvents();

                using (var key = Registry.CurrentUser.CreateSubKey(
                    @"Software\Microsoft\Windows\CurrentVersion\Uninstall\SheetAlign"
                ))
                {
                    if (key != null)
                    {
                        key.SetValue("DisplayName", "SheetAlign");
                        key.SetValue("DisplayVersion", "3.1.3");
                        key.SetValue("Publisher", "SheetAlign Studio");
                        key.SetValue("DisplayIcon", targetIco);
                        key.SetValue("InstallLocation", installDir);
                        key.SetValue("UninstallString", "\"" + targetUninst + "\" --uninstall");
                        key.SetValue("NoModify", 1, RegistryValueKind.DWord);
                        key.SetValue("NoRepair", 1, RegistryValueKind.DWord);
                    }
                }

                if (_virtualPrinterCb.Checked)
                {
                    _statusLbl.Text = "Installing 'SheetAlign' virtual printer (Admin)...";
                    Application.DoEvents();
                    try
                    {
                        var psi = new ProcessStartInfo("powershell.exe")
                        {
                            Arguments = "-NoProfile -ExecutionPolicy Bypass -File \"" + installPrinterPs + "\" -SheetAlignExe \"" + targetExe + "\"",
                            Verb = "runas",
                            UseShellExecute = true,
                        };
                        var p = Process.Start(psi);
                        if (p != null) p.WaitForExit();
                    }
                    catch
                    {
                        MessageBox.Show(
                            "Virtual printer installation was skipped or cancelled.\nYou can install it anytime later by running Install-SheetAlign-Printer.ps1 as Administrator.",
                            "SheetAlign",
                            MessageBoxButtons.OK,
                            MessageBoxIcon.Information
                        );
                    }
                }

                _progress.Value = 100;
                _statusLbl.Text = "Installed successfully.";
                Application.DoEvents();

                if (_launchCb.Checked)
                {
                    Process.Start(new ProcessStartInfo(targetExe) { UseShellExecute = true });
                }

                Close();
            }
            catch (Exception ex)
            {
                _statusLbl.Text = "Installation failed.";
                _installBtn.Enabled = true;
                MessageBox.Show("Failed to install SheetAlign:\n" + ex.Message, "SheetAlign Setup", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        }

        private static void ExtractResource(string name, string destPath)
        {
            for (int attempt = 0; attempt < 6; attempt++)
            {
                try
                {
                    using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream(name))
                    {
                        if (s == null) throw new InvalidOperationException("Missing resource: " + name);
                        using (var fs = File.Create(destPath))
                            s.CopyTo(fs);
                    }
                    return;
                }
                catch (IOException)
                {
                    if (attempt == 5) throw;
                    Thread.Sleep(300);
                }
            }
        }

        private static void CreateShortcut(string lnkPath, string targetPath, string iconPath, string description)
        {
            Type shellType = Type.GetTypeFromProgID("WScript.Shell");
            if (shellType == null) return;
            dynamic shell = Activator.CreateInstance(shellType);
            dynamic shortcut = shell.CreateShortcut(lnkPath);
            shortcut.TargetPath = targetPath;
            shortcut.WorkingDirectory = Path.GetDirectoryName(targetPath);
            shortcut.IconLocation = iconPath + ",0";
            shortcut.Description = description;
            shortcut.Save();
            Marshal.ReleaseComObject(shortcut);
            Marshal.ReleaseComObject(shell);
        }
    }
}
