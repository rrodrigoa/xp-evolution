// Trusted host source. No candidate script, command or filesystem path is accepted.
// https://learn.microsoft.com/en-us/windows/win32/procthread/job-objects
using System;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
namespace XPEvolution {
 public static class WindowsJobGuardian {
  [StructLayout(LayoutKind.Sequential)] struct BasicLimits {
   public long ProcessTime,JobTime; public uint Flags; public UIntPtr Minimum,Maximum;
   public uint ActiveLimit; public UIntPtr Affinity; public uint Priority,Scheduling;
  }
  [StructLayout(LayoutKind.Sequential)] struct IoCounters { public ulong ReadOps,WriteOps,OtherOps,ReadBytes,WriteBytes,OtherBytes; }
  [StructLayout(LayoutKind.Sequential)] struct ExtendedLimits {
   public BasicLimits Basic; public IoCounters Io; public UIntPtr ProcessMemory,JobMemory,PeakProcessMemory,PeakJobMemory;
  }
  [StructLayout(LayoutKind.Sequential)] struct Accounting {
   public long UserTime,KernelTime,PeriodUserTime,PeriodKernelTime; public uint PageFaults,TotalProcesses,ActiveProcesses,TerminatedProcesses;
  }
  [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)] static extern IntPtr CreateJobObject(IntPtr security,string name);
  [DllImport("kernel32.dll",SetLastError=true)] static extern bool SetInformationJobObject(IntPtr job,int kind,ref ExtendedLimits limits,uint size);
  [DllImport("kernel32.dll",SetLastError=true)] static extern bool QueryInformationJobObject(IntPtr job,int kind,out Accounting accounting,uint size,IntPtr returned);
  [DllImport("kernel32.dll",SetLastError=true)] static extern IntPtr OpenProcess(uint access,bool inherit,int pid);
  [DllImport("kernel32.dll",SetLastError=true)] static extern bool AssignProcessToJobObject(IntPtr job,IntPtr process);
  [DllImport("kernel32.dll",SetLastError=true)] static extern bool TerminateJobObject(IntPtr job,uint exitCode);
  [DllImport("kernel32.dll",SetLastError=true)] static extern bool TerminateProcess(IntPtr process,uint exitCode);
  [DllImport("kernel32.dll",SetLastError=true)] static extern uint WaitForSingleObject(IntPtr handle,uint milliseconds);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
  static void Check(bool value) { if(!value)throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error()); }
  public static int Run(int pid,string nonce) {
   IntPtr job=IntPtr.Zero,process=IntPtr.Zero;bool assigned=false;
   try {
    if(pid<1||nonce.Length!=36)throw new ArgumentException();
    process=OpenProcess(0x100100|0x1,false,pid);Check(process!=IntPtr.Zero);
    job=CreateJobObject(IntPtr.Zero,null);Check(job!=IntPtr.Zero);
    ExtendedLimits limits=new ExtendedLimits();limits.Basic.Flags=0x2000; // KILL_ON_JOB_CLOSE; no breakaway flags.
    Check(SetInformationJobObject(job,9,ref limits,(uint)Marshal.SizeOf(typeof(ExtendedLimits))));
    Check(AssignProcessToJobObject(job,process));assigned=true;
    Console.WriteLine("{\"phase\":\"ready\",\"pid\":"+pid+",\"nonce\":\""+nonce+"\"}");Console.Out.Flush();
    Task<string> input=Task.Run(()=>Console.ReadLine());
    while(WaitForSingleObject(process,100)==258&&!input.IsCompleted) { }
    Check(TerminateJobObject(job,1));
    DateTime deadline=DateTime.UtcNow.AddSeconds(5);Accounting accounting;
    do {
     Check(QueryInformationJobObject(job,1,out accounting,(uint)Marshal.SizeOf(typeof(Accounting)),IntPtr.Zero));
     if(accounting.ActiveProcesses==0)break;Thread.Sleep(20);
    } while(DateTime.UtcNow<deadline);
    if(accounting.ActiveProcesses!=0)throw new TimeoutException();
    Console.WriteLine("{\"phase\":\"closed\",\"active\":0,\"pid\":"+pid+",\"nonce\":\""+nonce+"\"}");Console.Out.Flush();return 0;
   } catch(Exception error) {
    Console.WriteLine("{\"phase\":\"failed\",\"code\":"+Marshal.GetHRForException(error)+"}");Console.Out.Flush();return 2;
   } finally {
    // If assignment failed, terminate the exact opened process handle rather
    // than guessing a process ID later. Closing a live job also kills its tree.
    if(!assigned&&process!=IntPtr.Zero)TerminateProcess(process,1);
    if(job!=IntPtr.Zero)CloseHandle(job);if(process!=IntPtr.Zero)CloseHandle(process);
   }
  }
 }
}
