class BaseDatasetImporter:
    def import_data(self, source_path: str):
        raise NotImplementedError("Dataset import is optional and not yet implemented — using simulated data.")


class UCIHouseholdImporter(BaseDatasetImporter):
    pass


class UKDaleImporter(BaseDatasetImporter):
    pass


class BDG2Importer(BaseDatasetImporter):
    pass
