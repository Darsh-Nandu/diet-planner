"""Every value a user or client can send, validated before it reaches any model or solver."""
from __future__ import annotations

from datetime import date
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator, model_validator

from app.catalogue import ALLERGENS

Slug = Annotated[str, StringConstraints(pattern=r"^[a-z0-9_]{1,40}$")]
Slot = Literal["breakfast", "lunch", "dinner", "snack"]
YesNo = Literal["yes", "no", "unknown"]
CONDITIONS = ("diabetes", "hypertension", "heart_disease", "thyroid", "pcos", "high_cholesterol", "fatty_liver", "gout",
              "coeliac", "kidney_disease", "liver_disease", "cancer", "post_bariatric", "other")
MEDICINES = ("insulin_or_sulfonylurea", "sglt2_inhibitor", "warfarin", "maoi", "levothyroxine", "metformin", "other")


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, allow_inf_nan=False)


class DoctorApproval(Strict):
    """Self-attested: the app cannot verify it, and says so."""
    confirmed: bool = False
    approved_on: date | None = None
    covers_weight_loss: bool = False


class Profile(Strict):
    age: int = Field(ge=1, le=110)
    sex: Literal["male", "female"]
    height_cm: float = Field(ge=100, le=230)
    weight_kg: float = Field(ge=25, le=300)
    activity: Literal["sedentary", "light", "moderate", "heavy"]
    goal: Literal["maintain", "lose", "gain"] = "maintain"
    goal_weight_kg: float | None = Field(default=None, ge=25, le=300)
    rate_kg_week: float = Field(default=0.5, gt=0, le=1.0)
    # Safety answers default to "unknown", never to "no".
    pregnant: YesNo = "unknown"
    breastfeeding: YesNo = "unknown"
    eating_disorder_history: YesNo = "unknown"
    conditions_answered: bool = False
    conditions: list[Literal[CONDITIONS]] = []
    medicines: list[Literal[MEDICINES]] = []
    doctor: DoctorApproval = DoctorApproval()
    allergies_answered: bool = False
    allergies: list[Literal[tuple(ALLERGENS)]] = []
    unlisted_allergies: list[Annotated[str, StringConstraints(min_length=2, max_length=40)]] = Field(default=[], max_length=10)
    diet: Literal["vegan", "vegetarian", "eggetarian", "nonveg"] = "vegetarian"
    no_onion_garlic: bool = False
    no_root_vegetables: bool = False
    max_spice: int = Field(default=3, ge=0, le=3)
    regions: list[Literal["north", "south", "east", "west"]] = []
    dislikes: list[Slug] = Field(default=[], max_length=60)
    household: int = Field(default=1, ge=1, le=12)

    @model_validator(mode="after")
    def _plausible(self):
        bmi = self.weight_kg / (self.height_cm / 100) ** 2
        if not 10 <= bmi <= 80:
            raise ValueError(f"Height {self.height_cm:g} cm and weight {self.weight_kg:g} kg do not fit together. "
                             "Please check the units: centimetres and kilograms.")
        if self.goal_weight_kg:
            if self.goal == "lose" and self.goal_weight_kg >= self.weight_kg:
                raise ValueError("The goal weight must be below the current weight for weight loss.")
            if self.goal == "gain" and self.goal_weight_kg <= self.weight_kg:
                raise ValueError("The goal weight must be above the current weight for weight gain.")
        return self


class PlanSettings(Strict):
    days: int = Field(default=7, ge=1, le=28)
    start: date | None = None
    budget_per_day: float | None = Field(default=None, ge=1, le=5000, description="Rupees per person per day")
    strict_budget: bool = False
    max_minutes: int = Field(default=60, ge=5, le=240, description="Longest any single dish may take")
    max_active_minutes_per_meal: int = Field(default=50, ge=5, le=240)
    variety: int = Field(default=2, ge=1, le=3, description="1 repeats allowed, 3 most varied")
    snacks: bool = True
    protein_boost: float = Field(default=1.0, ge=0.8, le=1.5)
    calorie_adjust: int = Field(default=0, ge=-300, le=300)
    taste_weight: float = Field(default=1.0, ge=0, le=3)
    exclude_ingredients: list[Slug] = Field(default=[], max_length=60)
    exclude_dishes: list[Slug] = Field(default=[], max_length=100)


class SlotRef(Strict):
    day: int = Field(ge=0, le=27)
    slot: Slot


class FeedbackIn(Strict):
    dish_id: Slug
    kind: Literal["like", "dislike", "cooked", "favourite", "swap_out"]
    reason: Literal["taste", "too_costly", "too_slow", "no_ingredients", "other"] | None = None


class WeightIn(Strict):
    day: date
    weight_kg: float = Field(ge=25, le=300)
    intake_kcal: float | None = Field(default=None, ge=0, le=8000)

    @field_validator("day")
    @classmethod
    def _not_future(cls, v):
        if v > date.today():
            raise ValueError("The date is in the future.")
        return v
