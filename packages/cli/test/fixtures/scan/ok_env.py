import os
from openai import OpenAI, AsyncOpenAI
from anthropic import Anthropic

client = OpenAI()
aclient = AsyncOpenAI(api_key=os.environ["OPENAI_API_KEY"], base_url=os.environ.get("OPENAI_BASE_URL"))
claude = Anthropic()
