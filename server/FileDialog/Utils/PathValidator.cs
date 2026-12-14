using System.IO;
using System.Linq;
using System.Collections.Generic;

namespace FileDialog.Utils
{
    public static class PathValidator
    {
        public static bool IsAllowed(string path, List<string> allowedRoots)
        {
            if(allowedRoots == null || allowedRoots.Count == 0) return true;
            string normalizedPath = Path.GetFullPath(path).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
            return allowedRoots.Any(root => normalizedPath.StartsWith(Path.GetFullPath(root).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar));
        }
    }
}