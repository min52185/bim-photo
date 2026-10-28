using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using Autodesk.Revit.ApplicationServices;
using Autodesk.Revit.DB;
using Autodesk.Revit.DB.Architecture;

namespace BimPhoto.ModelPrep;

/// <summary>
/// Room에 붙이는 공유 매개변수 3개 (결정 D-13).
/// GUID를 고정해 두어, 어느 모델 · 어느 컴퓨터에서 만들어도 같은 매개변수가 된다.
/// </summary>
internal static class SharedParams
{
    public const string GroupName = "현장사진";
    public const string Building = "현장사진_동";
    public const string Unit = "현장사진_호";
    public const string SpaceType = "현장사진_공간종류";

    private static readonly (string Name, Guid Guid, string Description)[] All =
    [
        (Building, new Guid("5b617347-47a7-4ba4-a42e-9d442afeea06"), "동. 비우면 프로젝트 정보의 건물 이름을 씀"),
        (Unit, new Guid("7b680203-1cd9-4115-b8aa-e3934442efc7"), "호. 공용부는 비움"),
        (SpaceType, new Guid("7e74fd11-90d1-4bef-8e54-75c71660a27d"), "공간 종류. 정해진 목록의 글자 그대로"),
    ];

    /// <summary>아직 Room에 붙어 있지 않은 매개변수 이름</summary>
    public static List<string> Missing(Document doc) =>
        All.Where(p => !IsBoundToRooms(doc, p.Name)).Select(p => p.Name).ToList();

    /// <summary>
    /// 빠진 매개변수를 만들어 Room에 인스턴스로 붙인다. 트랜잭션 안에서 부른다.
    /// 사용자의 공유 매개변수 파일 설정은 끝나면 원래대로 되돌린다.
    /// </summary>
    public static int EnsureBound(Application app, Document doc)
    {
        var missing = All.Where(p => !IsBoundToRooms(doc, p.Name)).ToList();
        if (missing.Count == 0)
            return 0;

        string original = app.SharedParametersFilename;
        string path = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "BimPhoto", "shared-parameters.txt");
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        if (!File.Exists(path))
            File.WriteAllText(path, "");

        try
        {
            app.SharedParametersFilename = path;
            DefinitionFile file = app.OpenSharedParameterFile()
                ?? throw new InvalidOperationException($"공유 매개변수 파일을 열 수 없습니다: {path}");
            DefinitionGroup group = file.Groups.get_Item(GroupName) ?? file.Groups.Create(GroupName);

            CategorySet rooms = app.Create.NewCategorySet();
            rooms.Insert(Category.GetCategory(doc, BuiltInCategory.OST_Rooms));

            foreach (var p in missing)
            {
                var def = group.Definitions.get_Item(p.Name) as ExternalDefinition
                          ?? (ExternalDefinition)group.Definitions.Create(
                              new ExternalDefinitionCreationOptions(p.Name, SpecTypeId.String.Text)
                              {
                                  GUID = p.Guid,
                                  Description = p.Description,
                              });

                InstanceBinding binding = app.Create.NewInstanceBinding(rooms);
                if (!doc.ParameterBindings.Insert(def, binding, GroupTypeId.IdentityData))
                    doc.ParameterBindings.ReInsert(def, binding, GroupTypeId.IdentityData);
            }
            return missing.Count;
        }
        finally
        {
            app.SharedParametersFilename = original;
        }
    }

    /// <summary>이름으로 확인한다. 손으로 먼저 만든 매개변수(GUID가 다름)도 그대로 인정한다</summary>
    private static bool IsBoundToRooms(Document doc, string name)
    {
        Category roomCat = Category.GetCategory(doc, BuiltInCategory.OST_Rooms);
        DefinitionBindingMapIterator it = doc.ParameterBindings.ForwardIterator();
        while (it.MoveNext())
        {
            if (it.Key?.Name == name && it.Current is InstanceBinding ib && ib.Categories.Contains(roomCat))
                return true;
        }
        return false;
    }

    public static string Get(Room room, string name) =>
        room.LookupParameter(name)?.AsString()?.Trim() ?? "";

    public static void Set(Room room, string name, string value)
    {
        Parameter? p = room.LookupParameter(name);
        if (p is null || p.IsReadOnly)
            throw new InvalidOperationException($"Room {room.Number}에 '{name}' 매개변수가 없습니다");
        p.Set(value);
    }
}
