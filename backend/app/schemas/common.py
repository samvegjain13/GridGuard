from pydantic import BaseModel, ConfigDict


class BaseSimulatedResponse(BaseModel):
    is_simulated: bool = True
    data_disclaimer: str = (
        "This data is simulated for demonstration purposes. Not real-world measurements."
    )

    model_config = ConfigDict(from_attributes=True)
