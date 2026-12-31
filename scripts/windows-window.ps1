# Screen and window measurements for the Windows jobs in build-windows.yml.
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class Win {
  [StructLayout(LayoutKind.Sequential)] public struct Rect { public int Left, Top, Right, Bottom; }
  [StructLayout(LayoutKind.Sequential)] public struct Point { public int X, Y; }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] public struct Mode {
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string Device;
    public short SpecVersion, DriverVersion, Size, DriverExtra; public int Fields, X, Y, Orientation, FixedOutput;
    public short Color, Duplex, YResolution, TTOption, Collate;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string Form;
    public short LogPixels; public int Bits, Width, Height, Flags, Frequency, IcmMethod, IcmIntent, Media, Dither, R1, R2, PanX, PanY;
  }
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool EnumDisplaySettingsW(string device, int n, ref Mode mode);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int ChangeDisplaySettingsW(ref Mode mode, int flags);
  [DllImport("user32.dll")] static extern bool SystemParametersInfoW(int action, int param, out Rect rect, int flags);
  [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr window, out Rect rect);
  [DllImport("user32.dll")] static extern bool ClientToScreen(IntPtr window, ref Point point);
  [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr window);
  [DllImport("user32.dll")] public static extern int GetSystemMetrics(int index);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  public static string UseLargestScreen() {
    var mode = new Mode(); mode.Size = (short)Marshal.SizeOf(typeof(Mode)); var best = mode; string all = "";
    for (int i = 0; EnumDisplaySettingsW(null, i, ref mode); i++) {
      string size = mode.Width + "x" + mode.Height; if (!all.Contains(size)) all += size + " ";
      if ((long)mode.Width * mode.Height > (long)best.Width * best.Height) best = mode;
    }
    return "available: " + all + "| chose " + best.Width + "x" + best.Height + ", result " + ChangeDisplaySettingsW(ref best, 0);
  }
  public static Rect WorkArea() { Rect r; SystemParametersInfoW(0x30, 0, out r, 0); return r; }
  /// The part of the window the app draws in, in screen pixels.
  public static Rect Client(IntPtr window) {
    Rect r; GetClientRect(window, out r); var p = new Point(); ClientToScreen(window, ref p);
    r.Left = p.X; r.Top = p.Y; r.Right += p.X; r.Bottom += p.Y; return r;
  }
}
'@
