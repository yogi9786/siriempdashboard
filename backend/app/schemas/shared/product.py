from typing import List, Optional
from pydantic import BaseModel, ConfigDict


class ProductLookupItem(BaseModel):
    id: int
    tag_no: str
    item_id: Optional[str] = None
    item_name: str
    sub_item: Optional[str] = None
    item_type: Optional[str] = None
    gross_weight: Optional[float] = 0.0
    net_weight: Optional[float] = 0.0
    pcs: Optional[int] = 1
    making_charges: Optional[float] = 0.0
    counter: Optional[str] = None
    is_sold: bool = False
    billing_status: Optional[str] = None
    source: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class ProductDetailResponse(BaseModel):
    id: int
    tag_no: str
    item_id: Optional[str] = None
    item_name: str
    sub_item: Optional[str] = None
    item_type: Optional[str] = None
    pcs: Optional[int] = 1
    gross_weight: Optional[float] = 0.0
    net_weight: Optional[float] = 0.0
    wastage_percent: Optional[float] = 0.0
    wastage: Optional[float] = 0.0
    mc_per_gram: Optional[float] = 0.0
    making_charges: Optional[float] = 0.0
    counter: Optional[str] = None
    size: Optional[str] = None
    rec_date: Optional[str] = None
    is_sold: bool = False
    sold_date: Optional[str] = None
    sold_customer_name: Optional[str] = None
    sold_phone: Optional[str] = None
    sold_value: Optional[float] = None
    sold_branch_code: Optional[str] = None
    sold_employee_name: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class PublicProductStatusResponse(BaseModel):
    found: bool
    tag_no: str
    product_name: Optional[str] = None
    item_type: Optional[str] = None
    gross_weight: Optional[float] = None
    net_weight: Optional[float] = None
    is_sold: bool = False
    status: str  # "SOLD", "AVAILABLE", or "NOT_FOUND"
    sold_date: Optional[str] = None
    sold_value: Optional[float] = None
    branch: Optional[str] = None


class BatchCheckRequest(BaseModel):
    tag_nos: List[str]
