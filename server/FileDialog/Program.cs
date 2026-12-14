using System;
using System.IO;
using System.Text.Json;
using System.Windows.Forms;
using FileDialog.Models;

namespace FileDialog
{
    static class Program
    {
        [STAThread]
        static void Main()
        {
            InputModel input = null;

            try
            {
                string stdin = Console.In.ReadToEnd();
                input = JsonSerializer.Deserialize<InputModel>(stdin);
            }
            catch(Exception ex)
            {
                Console.Error.WriteLine("Parse error: " + ex.Message);
                Environment.Exit(1);
            }

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            using(var form = new FormFileDialog(input))
            {
                var result = form.ShowDialog();

                OutputModel output;
                if(result == DialogResult.OK)
                {
                    output = new OutputModel
                    {
                        ok = true,
                        path = form.SelectedPath,
                        filename = form.SelectedFileName,
                        fullPath = Path.Combine(form.SelectedPath, form.SelectedFileName)
                    };
                }
                else
                {
                    output = new OutputModel { ok = false, msg = "cancel" };
                }

                string json = JsonSerializer.Serialize(output);
                Console.WriteLine(json);
            }
        }
    }
}
