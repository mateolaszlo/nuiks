from __future__ import annotations

import os
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import inspect
from sqlalchemy.exc import IntegrityError

from studyvault_backend_common.models import AuthenticatedUser, FileRecord, FolderRecord
from tests.conftest import load_service_module


def build_repository():
    module = load_service_module("catalog", "app.repositories.catalog")
    repository = module.SqlAlchemyCatalogRepository("sqlite+pysqlite:///:memory:")
    repository.create_tables()
    return repository


def build_postgres_repository():
    database_url = os.getenv("STUDYVAULT_TEST_POSTGRES_URL")
    if not database_url:
        pytest.skip("STUDYVAULT_TEST_POSTGRES_URL is not configured for PostgreSQL repository tests")
    module = load_service_module("catalog", "app.repositories.catalog")
    repository = module.SqlAlchemyCatalogRepository(database_url)
    module.Base.metadata.drop_all(repository.engine)
    repository.create_tables()
    return module, repository


def test_create_tables_bootstraps_files_and_folders() -> None:
    repository = build_repository()

    tables = set(inspect(repository.engine).get_table_names())

    assert tables == {"files", "folders"}


def test_catalog_partial_indexes_define_sqlite_and_postgres_predicates() -> None:
    module = load_service_module("catalog", "app.models.file_record")

    expected_partial_indexes = {
        "uq_folders_active_sibling_name": "trashed_at IS NULL",
        "idx_folders_owner_parent_active": "trashed_at IS NULL",
        "idx_folders_owner_purge_after": "trashed_at IS NOT NULL",
        "uq_files_active_sibling_name": "trashed_at IS NULL",
        "idx_files_owner_parent_active": "trashed_at IS NULL",
        "idx_files_owner_purge_after": "trashed_at IS NOT NULL",
    }

    indexes = {
        index.name: index
        for table in module.Base.metadata.tables.values()
        for index in table.indexes
    }

    for index_name, predicate in expected_partial_indexes.items():
        index = indexes[index_name]
        sqlite_where = index.dialect_options["sqlite"].get("where")
        postgresql_where = index.dialect_options["postgresql"].get("where")

        assert str(sqlite_where) == predicate
        assert str(postgresql_where) == predicate


def test_file_metadata_round_trips_drive_fields() -> None:
    repository = build_repository()
    trashed_at = datetime(2026, 4, 8, tzinfo=timezone.utc)
    purge_after = trashed_at + timedelta(days=30)
    record = FileRecord(
        file_id="file-1",
        owner_id="user-1",
        filename="Notes.txt",
        mime_type="text/plain",
        size=42,
        tags=["school"],
        object_key="user-1/file-1",
        created_at=datetime(2026, 4, 1, tzinfo=timezone.utc),
        updated_at=datetime(2026, 4, 2, tzinfo=timezone.utc),
        parent_folder_id="folder-1",
        trashed_at=trashed_at,
        purge_after=purge_after,
        original_parent_folder_id="folder-0",
    )

    repository.create_file(record)
    stored = repository.get_file("user-1", "file-1")

    assert stored is not None
    assert stored.parent_folder_id == "folder-1"
    assert stored.updated_at == datetime(2026, 4, 2, tzinfo=timezone.utc)
    assert stored.trashed_at == trashed_at
    assert stored.purge_after == purge_after
    assert stored.original_parent_folder_id == "folder-0"


def test_folder_metadata_round_trips_drive_fields() -> None:
    repository = build_repository()
    folder = FolderRecord(
        folder_id="folder-1",
        owner_id="user-1",
        name="Course Notes",
        normalized_name="course notes",
        parent_folder_id=None,
        path_depth=0,
        created_at=datetime(2026, 4, 1, tzinfo=timezone.utc),
        updated_at=datetime(2026, 4, 3, tzinfo=timezone.utc),
        trashed_at=datetime(2026, 4, 8, tzinfo=timezone.utc),
        purge_after=datetime(2026, 5, 8, tzinfo=timezone.utc),
        original_parent_folder_id="archive-1",
        deleted_by_cascade=True,
    )

    repository.create_folder(folder)
    stored = repository.get_folder("user-1", "folder-1")

    assert stored is not None
    assert stored.normalized_name == "course notes"
    assert stored.updated_at == datetime(2026, 4, 3, tzinfo=timezone.utc)
    assert stored.trashed_at == datetime(2026, 4, 8, tzinfo=timezone.utc)
    assert stored.purge_after == datetime(2026, 5, 8, tzinfo=timezone.utc)
    assert stored.deleted_by_cascade is True


def test_active_sibling_folder_names_must_be_unique() -> None:
    repository = build_repository()
    repository.create_folder(
        FolderRecord.create(owner_id="user-1", name="Projects", parent_folder_id=None, path_depth=0)
    )

    with pytest.raises(IntegrityError):
        repository.create_folder(
            FolderRecord.create(owner_id="user-1", name="projects", parent_folder_id=None, path_depth=0)
        )


def test_active_sibling_filenames_must_be_unique() -> None:
    repository = build_repository()
    repository.create_file(
        FileRecord(
            file_id="file-1",
            owner_id="user-1",
            filename="Outline.pdf",
            mime_type="application/pdf",
            size=10,
            tags=[],
            object_key="user-1/file-1",
        )
    )

    with pytest.raises(IntegrityError):
        repository.create_file(
            FileRecord(
                file_id="file-2",
                owner_id="user-1",
                filename="outline.pdf",
                mime_type="application/pdf",
                size=11,
                tags=[],
                object_key="user-1/file-2",
            )
        )


def test_postgres_trashed_file_does_not_block_same_name_active_reuse() -> None:
    module, repository = build_postgres_repository()
    try:
        trashed = FileRecord(
            file_id="file-1",
            owner_id="user-1",
            filename="Outline.pdf",
            mime_type="application/pdf",
            size=10,
            tags=[],
            object_key="user-1/file-1",
            trashed_at=datetime(2026, 4, 8, tzinfo=timezone.utc),
        )
        replacement = FileRecord(
            file_id="file-2",
            owner_id="user-1",
            filename="outline.pdf",
            mime_type="application/pdf",
            size=11,
            tags=[],
            object_key="user-1/file-2",
        )

        repository.create_file(trashed)
        repository.create_file(replacement)

        stored = repository.get_file("user-1", "file-2")
        assert stored is not None
        assert stored.filename == "outline.pdf"
    finally:
        module.Base.metadata.drop_all(repository.engine)


def test_list_items_returns_mixed_active_children_only() -> None:
    repository = build_repository()
    repository.create_folder(
        FolderRecord(
            folder_id="folder-parent",
            owner_id="user-1",
            name="Parent",
            normalized_name="parent",
            path_depth=0,
        )
    )
    repository.create_folder(
        FolderRecord(
            folder_id="folder-active",
            owner_id="user-1",
            name="Alpha",
            normalized_name="alpha",
            parent_folder_id="folder-parent",
            path_depth=1,
        )
    )
    repository.create_folder(
        FolderRecord(
            folder_id="folder-trashed",
            owner_id="user-1",
            name="Hidden",
            normalized_name="hidden",
            parent_folder_id="folder-parent",
            path_depth=1,
            trashed_at=datetime(2026, 4, 8, tzinfo=timezone.utc),
        )
    )
    repository.create_file(
        FileRecord(
            file_id="file-active",
            owner_id="user-1",
            filename="beta.txt",
            mime_type="text/plain",
            size=12,
            tags=[],
            object_key="user-1/file-active",
            parent_folder_id="folder-parent",
        )
    )
    repository.create_file(
        FileRecord(
            file_id="file-trashed",
            owner_id="user-1",
            filename="gamma.txt",
            mime_type="text/plain",
            size=13,
            tags=[],
            object_key="user-1/file-trashed",
            parent_folder_id="folder-parent",
            trashed_at=datetime(2026, 4, 8, tzinfo=timezone.utc),
        )
    )

    items = repository.list_items("user-1", "folder-parent")

    assert [(item.kind, item.name) for item in items] == [("folder", "Alpha"), ("file", "beta.txt")]


def test_list_trashed_items_returns_files_and_folders() -> None:
    repository = build_repository()
    repository.create_folder(
        FolderRecord(
            folder_id="folder-1",
            owner_id="user-1",
            name="Folder Trash",
            normalized_name="folder trash",
            path_depth=0,
            trashed_at=datetime(2026, 4, 8, 9, tzinfo=timezone.utc),
            purge_after=datetime(2026, 5, 8, 9, tzinfo=timezone.utc),
        )
    )
    repository.create_file(
        FileRecord(
            file_id="file-1",
            owner_id="user-1",
            filename="File Trash.txt",
            mime_type="text/plain",
            size=1,
            tags=[],
            object_key="user-1/file-1",
            trashed_at=datetime(2026, 4, 8, 10, tzinfo=timezone.utc),
            purge_after=datetime(2026, 5, 8, 10, tzinfo=timezone.utc),
        )
    )

    items = repository.list_trashed_items("user-1")

    assert [(item.kind, item.name) for item in items] == [("folder", "Folder Trash"), ("file", "File Trash.txt")]


def test_get_folder_ancestors_returns_root_to_parent_chain() -> None:
    repository = build_repository()
    repository.create_folder(
        FolderRecord(
            folder_id="root-folder",
            owner_id="user-1",
            name="Root Folder",
            normalized_name="root folder",
            path_depth=0,
        )
    )
    repository.create_folder(
        FolderRecord(
            folder_id="child-folder",
            owner_id="user-1",
            name="Child Folder",
            normalized_name="child folder",
            parent_folder_id="root-folder",
            path_depth=1,
        )
    )
    repository.create_folder(
        FolderRecord(
            folder_id="leaf-folder",
            owner_id="user-1",
            name="Leaf Folder",
            normalized_name="leaf folder",
            parent_folder_id="child-folder",
            path_depth=2,
        )
    )

    ancestors = repository.get_folder_ancestors("user-1", "leaf-folder")

    assert [folder.folder_id for folder in ancestors] == ["root-folder", "child-folder"]


def test_list_expired_trashed_items_filters_by_purge_after() -> None:
    repository = build_repository()
    now = datetime(2026, 4, 8, tzinfo=timezone.utc)
    repository.create_folder(
        FolderRecord(
            folder_id="folder-expired",
            owner_id="user-1",
            name="Expired Folder",
            normalized_name="expired folder",
            path_depth=0,
            trashed_at=now - timedelta(days=10),
            purge_after=now - timedelta(minutes=1),
        )
    )
    repository.create_folder(
        FolderRecord(
            folder_id="folder-fresh",
            owner_id="user-1",
            name="Fresh Folder",
            normalized_name="fresh folder",
            path_depth=0,
            trashed_at=now - timedelta(days=1),
            purge_after=now + timedelta(days=1),
        )
    )
    repository.create_file(
        FileRecord(
            file_id="file-expired",
            owner_id="user-1",
            filename="expired.txt",
            mime_type="text/plain",
            size=5,
            tags=[],
            object_key="user-1/file-expired",
            trashed_at=now - timedelta(days=5),
            purge_after=now,
        )
    )
    repository.create_file(
        FileRecord(
            file_id="file-fresh",
            owner_id="user-1",
            filename="fresh.txt",
            mime_type="text/plain",
            size=6,
            tags=[],
            object_key="user-1/file-fresh",
            trashed_at=now - timedelta(days=1),
            purge_after=now + timedelta(hours=1),
        )
    )

    expired_folders = repository.list_expired_trashed_folders(now)
    expired_files = repository.list_expired_trashed_files(now)

    assert [folder.folder_id for folder in expired_folders] == ["folder-expired"]
    assert [file.file_id for file in expired_files] == ["file-expired"]


def test_get_folder_stats_sums_nested_active_descendants() -> None:
    repository = build_repository()
    root = FolderRecord.create(owner_id="user-1", name="Root", path_depth=0)
    child = FolderRecord.create(owner_id="user-1", name="Child", parent_folder_id=root.folder_id, path_depth=1)
    leaf = FolderRecord.create(owner_id="user-1", name="Leaf", parent_folder_id=child.folder_id, path_depth=2)
    repository.create_folder(root)
    repository.create_folder(child)
    repository.create_folder(leaf)
    root_file = FileRecord.create(owner_id="user-1", filename="root.txt", mime_type="text/plain", size=5, tags=[])
    root_file.parent_folder_id = root.folder_id
    child_file = FileRecord.create(owner_id="user-1", filename="child.txt", mime_type="text/plain", size=7, tags=[])
    child_file.parent_folder_id = child.folder_id
    leaf_file = FileRecord.create(owner_id="user-1", filename="leaf.txt", mime_type="text/plain", size=11, tags=[])
    leaf_file.parent_folder_id = leaf.folder_id
    repository.create_file(root_file)
    repository.create_file(child_file)
    repository.create_file(leaf_file)

    stats = repository.get_folder_stats("user-1", root.folder_id)

    assert stats.folder_id == root.folder_id
    assert stats.total_size_bytes == 23
    assert stats.file_count == 3
    assert stats.folder_count == 2


def test_get_folder_stats_excludes_trashed_descendants() -> None:
    repository = build_repository()
    root = FolderRecord.create(owner_id="user-1", name="Root", path_depth=0)
    active_child = FolderRecord.create(owner_id="user-1", name="Active", parent_folder_id=root.folder_id, path_depth=1)
    trashed_child = FolderRecord.create(owner_id="user-1", name="Trashed", parent_folder_id=root.folder_id, path_depth=1)
    trashed_child.trashed_at = datetime(2026, 4, 8, tzinfo=timezone.utc)
    repository.create_folder(root)
    repository.create_folder(active_child)
    repository.create_folder(trashed_child)
    active_file = FileRecord.create(owner_id="user-1", filename="keep.txt", mime_type="text/plain", size=4, tags=[])
    active_file.parent_folder_id = active_child.folder_id
    trashed_root_file = FileRecord.create(
        owner_id="user-1",
        filename="ignore-root-trashed.txt",
        mime_type="text/plain",
        size=6,
        tags=[],
    )
    trashed_root_file.parent_folder_id = root.folder_id
    trashed_root_file.trashed_at = datetime(2026, 4, 8, tzinfo=timezone.utc)
    hidden_file = FileRecord.create(
        owner_id="user-1",
        filename="ignore-trashed-folder.txt",
        mime_type="text/plain",
        size=9,
        tags=[],
    )
    hidden_file.parent_folder_id = trashed_child.folder_id
    repository.create_file(active_file)
    repository.create_file(trashed_root_file)
    repository.create_file(hidden_file)

    stats = repository.get_folder_stats("user-1", root.folder_id)

    assert stats.total_size_bytes == 4
    assert stats.file_count == 1
    assert stats.folder_count == 1


def test_get_folder_stats_returns_zero_for_empty_folder() -> None:
    repository = build_repository()
    root = FolderRecord.create(owner_id="user-1", name="Empty", path_depth=0)
    repository.create_folder(root)

    stats = repository.get_folder_stats("user-1", root.folder_id)

    assert stats.total_size_bytes == 0
    assert stats.file_count == 0
    assert stats.folder_count == 0


def test_get_user_storage_usage_sums_active_bytes_only() -> None:
    repository = build_repository()
    active = FileRecord.create(
        owner_id="user-1",
        filename="active.txt",
        mime_type="text/plain",
        size=10,
        tags=[],
    )
    trashed = FileRecord.create(
        owner_id="user-1",
        filename="trashed.txt",
        mime_type="text/plain",
        size=5,
        tags=[],
    )
    trashed.trashed_at = datetime(2026, 4, 10, tzinfo=timezone.utc)
    other_user = FileRecord.create(
        owner_id="user-2",
        filename="other.txt",
        mime_type="text/plain",
        size=7,
        tags=[],
    )
    repository.create_file(active)
    repository.create_file(trashed)
    repository.create_file(other_user)

    usage = repository.get_user_storage_usage("user-1", max_bytes=100)

    assert usage.owner_id == "user-1"
    assert usage.used_bytes == 10
    assert usage.max_bytes == 100


def test_get_user_storage_usage_returns_zero_for_owner_without_files() -> None:
    repository = build_repository()

    usage = repository.get_user_storage_usage("missing-user", max_bytes=200)

    assert usage.owner_id == "missing-user"
    assert usage.used_bytes == 0
    assert usage.max_bytes == 200


def test_catalog_service_get_folder_stats_returns_recursive_totals() -> None:
    repository = build_repository()
    service_module = load_service_module("catalog", "app.services.catalog")
    root = FolderRecord.create(owner_id="user-1", name="Root", path_depth=0)
    child = FolderRecord.create(owner_id="user-1", name="Child", parent_folder_id=root.folder_id, path_depth=1)
    repository.create_folder(root)
    repository.create_folder(child)
    root_file = FileRecord.create(owner_id="user-1", filename="root.txt", mime_type="text/plain", size=2, tags=[])
    root_file.parent_folder_id = root.folder_id
    child_file = FileRecord.create(owner_id="user-1", filename="child.txt", mime_type="text/plain", size=8, tags=[])
    child_file.parent_folder_id = child.folder_id
    repository.create_file(root_file)
    repository.create_file(child_file)
    service = service_module.CatalogService(repository)
    user = AuthenticatedUser(subject="user-1", email="user@example.com", username="user-1", roles=["user"], token="test")

    response = service.get_folder_stats(user, root.folder_id)

    assert response.folder_id == root.folder_id
    assert response.total_size_bytes == 10
    assert response.file_count == 2
    assert response.folder_count == 1


def test_catalog_service_get_folder_stats_rejects_trashed_folder() -> None:
    repository = build_repository()
    service_module = load_service_module("catalog", "app.services.catalog")
    folder = FolderRecord.create(owner_id="user-1", name="Trash", path_depth=0)
    folder.trashed_at = datetime(2026, 4, 8, tzinfo=timezone.utc)
    repository.create_folder(folder)
    service = service_module.CatalogService(repository)
    user = AuthenticatedUser(subject="user-1", email="user@example.com", username="user-1", roles=["user"], token="test")

    with pytest.raises(service_module.HTTPException) as exc_info:
        service.get_folder_stats(user, folder.folder_id)

    assert exc_info.value.status_code == 404
    assert exc_info.value.detail == "Folder not found"


def test_catalog_service_get_user_storage_usage_returns_active_bytes_only() -> None:
    repository = build_repository()
    service_module = load_service_module("catalog", "app.services.catalog")
    active = FileRecord.create(
        owner_id="user-1",
        filename="active.txt",
        mime_type="text/plain",
        size=9,
        tags=[],
    )
    trashed = FileRecord.create(
        owner_id="user-1",
        filename="trashed.txt",
        mime_type="text/plain",
        size=4,
        tags=[],
    )
    trashed.trashed_at = datetime(2026, 4, 10, tzinfo=timezone.utc)
    repository.create_file(active)
    repository.create_file(trashed)
    service = service_module.CatalogService(repository, user_storage_quota_bytes=25)

    response = service.get_user_storage_usage("user-1")

    assert response.owner_id == "user-1"
    assert response.used_bytes == 9
    assert response.max_bytes == 25


def test_catalog_service_get_my_storage_usage_uses_authenticated_subject() -> None:
    repository = build_repository()
    service_module = load_service_module("catalog", "app.services.catalog")
    repository.create_file(
        FileRecord.create(
            owner_id="user-1",
            filename="active.txt",
            mime_type="text/plain",
            size=6,
            tags=[],
        )
    )
    repository.create_file(
        FileRecord.create(
            owner_id="user-2",
            filename="other.txt",
            mime_type="text/plain",
            size=99,
            tags=[],
        )
    )
    service = service_module.CatalogService(repository, user_storage_quota_bytes=30)
    user = AuthenticatedUser(subject="user-1", email="user@example.com", username="user-1", roles=["user"], token="test")

    response = service.get_my_storage_usage(user)

    assert response.owner_id == "user-1"
    assert response.used_bytes == 6
    assert response.max_bytes == 30
